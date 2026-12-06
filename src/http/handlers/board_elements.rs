use std::collections::HashMap;

use laravel::http::NoContent;
use laravel::prelude::*;
use serde_json::{Value, json};

use crate::models::{Board, User};

#[laravel::input]
#[validate(authenticated)]
pub struct ElementChanges {
    #[serde(default)]
    pub upserts: HashMap<String, Value>,
    #[serde(default)]
    #[validate(max_items(500))]
    pub deletes: Vec<String>,
}

pub async fn show(board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Json<Value>> {
    board.authorize_member(&user).await?;

    Ok(Json(json!({ "elements": board.elements })))
}

pub async fn update(
    board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(changes): Valid<ElementChanges>,
) -> laravel::Result<NoContent> {
    board.authorize_member(&user).await?;

    let upserts = Value::Object(changes.upserts.into_iter().collect());

    board.apply_changes(&upserts, &changes.deletes).await?;

    Ok(NoContent)
}
