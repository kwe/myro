use std::collections::HashMap;

use laravel::inertia::{self, Page, props};
use laravel::model::{Joined, create, update};
use laravel::prelude::*;
use laravel::str;
use serde::Serialize;
use serde_json::{Value, json};

use crate::models::{Board, Comment, Folder, Membership, Role, User};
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

#[laravel::query]
#[derive(Serialize)]
pub struct BoardFilters {
    #[default]
    #[validate(max_length(100))]
    pub q: String,
    pub folder: Option<u64>,
    #[validate(max_length(30))]
    pub tag: Option<String>,
    #[default]
    pub favorites: bool,
}

#[laravel::auth::page(home)]
pub async fn index(
    Authenticated(user): Authenticated<User>,
    Query(filters): Query<BoardFilters>,
) -> laravel::Result<Page> {
    let boards = user
        .boards()
        .joined()
        .query(|boards| {
            boards
                .with(Board::user)
                .when_some(filters.folder, |boards, folder| {
                    boards.filter(Membership::folder_id.eq(folder))
                })
                .when(filters.favorites, |boards| {
                    boards.filter(Membership::favorited_at.is_not_null())
                })
                .when_some(filters.tag.as_deref(), |boards, tag| {
                    boards.filter(Board::tags.json_contains(tag))
                })
                .when(!filters.q.is_empty(), |boards| {
                    boards.filter(Board::matching(&filters.q))
                })
                .latest(Board::updated_at)
        })
        .get()
        .await?;

    let folders = user
        .folders()
        .with_count(Folder::boards)
        .order_by(Folder::name.asc())
        .get()
        .await?;
    let tags = user.board_tags().await?;
    let boards: Vec<Value> = boards
        .iter()
        .map(|board| dashboard_card(board, &filters.q))
        .collect::<Result<_, _>>()?;

    Ok(inertia::render(
        "Boards/Index",
        props! { boards, folders, tags, filters },
    ))
}

/// Cards carry an element count and matching snippets instead of the board's elements, which can be large...
fn dashboard_card(board: &Joined<Board, Membership>, search: &str) -> laravel::Result<Value> {
    let mut card = serde_json::to_value(board)?;

    if let Some(card) = card.as_object_mut() {
        card.remove("elements");
        card.insert("element_count".into(), board.element_count().into());
        card.insert("matches".into(), board.texts_matching(search, 3).into());
    }

    Ok(card)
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
        .with(Comment::resolved_by)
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
    board.authorize_owner(&user).await?;

    board.delete().await?;

    Ok(redirect!(index))
}
