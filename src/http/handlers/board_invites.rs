use laravel::prelude::*;

use crate::http::handlers::boards;
use crate::models::{Board, User};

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
        board.members().attach(&user).await?;
    }

    Ok(redirect!(boards::show, &board))
}
