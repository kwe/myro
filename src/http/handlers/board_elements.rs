use std::collections::HashMap;

use laravel::http::NoContent;
use laravel::prelude::*;
use serde_json::{Value, json};

use crate::models::{Board, Role, User};
use crate::support::elements;

#[laravel::input]
#[validate(authenticated)]
pub struct ElementChanges {
    #[serde(default)]
    #[validate(max_items(2000))]
    pub upserts: HashMap<String, Value>,
    #[serde(default)]
    #[validate(max_items(500), each(max_length(64)))]
    pub deletes: Vec<String>,
}

pub async fn show(board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Json<Value>> {
    board.authorize(&user, Role::Viewer).await?;

    Ok(Json(json!({ "elements": board.elements })))
}

pub async fn update(
    board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(changes): Valid<ElementChanges>,
) -> laravel::Result<NoContent> {
    board.authorize(&user, Role::Editor).await?;

    let upserts = match elements::validated(changes.upserts) {
        Ok(upserts) => upserts,
        Err((key, message)) => laravel::validation::invalid!(format!("upserts.{key}") => message),
    };

    board.apply_changes(&upserts, &changes.deletes).await?;

    Ok(NoContent)
}
