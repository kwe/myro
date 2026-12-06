use laravel::prelude::*;
use serde_json::{Value, json};

use crate::models::Board;

/// A cheap check for public viewers, so they download the board again only after it has changed...
pub async fn show(Params(token): Params<String>) -> laravel::Result<Json<Value>> {
    let board = Board::query()
        .filter(Board::public_token.eq(token))
        .first()
        .await?
        .or_abort(404)?;

    Ok(Json(json!({ "updated_at": board.updated_at })))
}
