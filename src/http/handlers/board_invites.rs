use laravel::model::update;
use laravel::prelude::*;
use laravel::str;

use crate::http::handlers::{board_members, boards};
use crate::models::{Board, Role, User};

#[laravel::input(fills = Board)]
#[validate(authenticated)]
pub struct InviteRole {
    pub invite_role: Role,
}

pub async fn show(
    Params(token): Params<String>,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<Redirect> {
    let board = Board::query()
        .filter(Board::share_token.eq(token))
        .first()
        .await?
        .or_abort(404)?;

    if !board.has_member(&user).await? {
        board.add_member(&user, board.invite_role).await?;
        board_members::announce(&board, &user, Some(board.invite_role)).await?;
    }

    Ok(redirect!(boards::show, &board))
}

/// Replaces the invite link so the old one stops working...
pub async fn store(mut board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    board.authorize_owner(&user).await?;

    update!(board {
        share_token: str::random(40)
    })
    .await?;

    Ok(Redirect::back())
}

pub async fn update(
    mut board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<InviteRole>,
) -> laravel::Result<Redirect> {
    board.authorize_owner(&user).await?;

    update!(board { ..input }).await?;

    Ok(Redirect::back())
}
