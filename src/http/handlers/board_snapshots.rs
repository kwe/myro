use laravel::http::NoContent;
use laravel::model::create;
use laravel::prelude::*;
use serde_json::{Value, json};

use crate::models::{Board, Snapshot, User};

#[laravel::input]
#[validate(authenticated)]
pub struct NewSnapshot {
    #[validate(required, max_length(120))]
    pub name: String,
}

pub async fn index(board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Json<Value>> {
    board.authorize_member(&user).await?;

    let snapshots = board
        .snapshots()
        .with(Snapshot::user)
        .latest(Snapshot::created_at)
        .limit(100)
        .get()
        .await?;

    Ok(Json(json!({ "snapshots": snapshots })))
}

/// Copies the board's stored elements, so clients save their pending edits before asking for a snapshot.
pub async fn store(
    board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<NewSnapshot>,
) -> laravel::Result<Json<Value>> {
    board.authorize_member(&user).await?;

    let snapshot = create!(Snapshot {
        board: &board,
        user: &user,
        name: &input.name,
        elements: board.elements.clone(),
    })
    .await?;
    let snapshot = Snapshot::query().with(Snapshot::user).find_or_fail(snapshot.id).await?;

    Ok(Json(json!({ "snapshot": snapshot })))
}

pub async fn show(
    board: Board,
    snapshot: Snapshot,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<Json<Value>> {
    board.authorize_member(&user).await?;

    Ok(Json(json!({ "elements": snapshot.elements })))
}

pub async fn destroy(
    board: Board,
    snapshot: Snapshot,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<NoContent> {
    board.authorize_member(&user).await?;
    laravel::abort_unless(snapshot.user_id == user.id || board.is_owned_by(&user), 403)?;

    snapshot.delete().await?;

    Ok(NoContent)
}
