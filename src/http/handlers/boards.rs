use std::collections::HashMap;

use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::str;
use serde_json::{Value, json};

use crate::models::{Board, Comment, Role, User};
use crate::support::elements;

#[laravel::input]
#[validate(authenticated)]
pub struct NewBoard {
    #[validate(required, max_length(120))]
    pub name: String,
    #[serde(default)]
    #[validate(max_items(2000))]
    pub elements: HashMap<String, Value>,
}

#[laravel::input(fills = Board)]
#[validate(authenticated)]
pub struct RenameBoard {
    #[validate(required, max_length(120))]
    pub name: String,
}

#[laravel::auth::page(home)]
pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    let boards = user
        .boards()
        .query()
        .with(Board::user)
        .latest(Board::updated_at)
        .get()
        .await?;

    Ok(inertia::render("Boards/Index", props! { boards }))
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<NewBoard>,
) -> laravel::Result<Redirect> {
    let elements = match elements::validated(input.elements) {
        Ok(elements) => elements,
        Err((key, message)) => laravel::validation::invalid!(format!("elements.{key}") => message),
    };

    let board = create!(Board {
        user: &user,
        name: &input.name,
        elements,
        share_token: str::random(40),
    })
    .await?;

    board.add_member(&user, Role::Editor).await?;

    Ok(redirect!(show, &board))
}

pub async fn show(board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    let role = board.authorize(&user, Role::Viewer).await?;

    let comments = board
        .comments()
        .with(Comment::user)
        .oldest(Comment::created_at)
        .get()
        .await?;

    let members: Vec<Value> = board
        .members()
        .joined()
        .get()
        .await?
        .iter()
        .map(|member| {
            json!({
                "id": member.id,
                "name": member.name,
                "role": member.join.role,
                "is_owner": board.is_owned_by(member),
            })
        })
        .collect();

    let is_owner = board.is_owned_by(&user);
    let channel = board.channel();
    let sharing = if is_owner { Some(sharing(&board)?) } else { None };

    Ok(inertia::render(
        "Boards/Show",
        props! { board, comments, role, is_owner, members, sharing, channel },
    ))
}

/// Only the owner sees the links that let other people in...
fn sharing(board: &Board) -> laravel::Result<Value> {
    let invite_url = route!(crate::http::handlers::board_invites::show, &board.share_token)?;
    let public_url = match &board.public_token {
        Some(token) => Some(route!(crate::http::handlers::public_boards::show, token)?),
        None => None,
    };

    Ok(json!({
        "invite_url": invite_url,
        "invite_role": board.invite_role,
        "public_url": public_url,
    }))
}

pub async fn update(
    mut board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<RenameBoard>,
) -> laravel::Result<Redirect> {
    board.authorize(&user, Role::Editor).await?;

    update!(board { ..input }).await?;

    Ok(Redirect::back())
}

pub async fn destroy(board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    board.authorize_member(&user).await?;
    board.authorize_owner(&user)?;

    board.delete().await?;

    Ok(redirect!(index))
}
