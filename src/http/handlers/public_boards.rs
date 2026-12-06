use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use serde_json::json;

use crate::models::Board;

pub async fn show(Params(token): Params<String>) -> laravel::Result<Page> {
    let board = Board::query()
        .with(Board::user)
        .filter(Board::public_token.eq(token))
        .first()
        .await?
        .or_abort(404)?;

    let board = json!({
        "name": board.name,
        "elements": board.elements,
        "owner": board.user.name,
        "updated_at": board.updated_at,
    });

    Ok(inertia::render("Boards/Public", props! { board }))
}
