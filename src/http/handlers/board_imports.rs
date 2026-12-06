use laravel::prelude::*;
use laravel::rate_limit::{self, Limit};
use laravel::task;
use serde_json::{Value, json};

use crate::models::{Board, Role, User};
use crate::support::diagrams;

#[laravel::input]
#[validate(authenticated)]
pub struct DiagramImport {
    #[validate(required, max_length(1_000_000))]
    pub source: String,
}

/// Converts a draw.io or Mermaid diagram into elements; the editor places them and saves them like any other edit.
pub async fn store(
    board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<DiagramImport>,
) -> laravel::Result<Json<Value>> {
    board.authorize(&user, Role::Editor).await?;
    rate_limit::attempt(&format!("imports:{}", user.id), Limit::per_minute(20)).await??;

    // Parsing and layout are CPU-bound, so keep them off the threads that serve other requests.
    match task::spawn_blocking(move || diagrams::import(&input.source)).await? {
        Ok(elements) => Ok(Json(json!({ "elements": elements }))),
        Err(message) => laravel::validation::invalid!(source => message),
    }
}
