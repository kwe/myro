use std::collections::HashMap;

use laravel::http::NoContent;
use laravel::model::create;
use laravel::prelude::*;
use serde_json::{Value, json};

use crate::models::{Board, Role, Snapshot, User};
use crate::support::elements;

const PAGE: u64 = 30;
const MAX_PER_BOARD: u64 = 200;

#[laravel::query]
pub struct HistoryPage {
    before: Option<u64>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct NewSnapshot {
    #[validate(required, max_length(120))]
    pub name: String,
    #[serde(default)]
    #[validate(max_items(10000))]
    pub elements: HashMap<String, Value>,
}

/// Newest first, a page at a time; pass the last id seen as `before` to load older snapshots.
pub async fn index(
    board: Board,
    Authenticated(user): Authenticated<User>,
    Query(page): Query<HistoryPage>,
) -> laravel::Result<Json<Value>> {
    board.authorize(&user, Role::Viewer).await?;

    let mut query = board.snapshots().with(Snapshot::user);

    if let Some(before) = page.before {
        query = query.filter(Snapshot::id.lt(before));
    }

    let mut snapshots = query.latest(Snapshot::id).limit(PAGE + 1).get().await?;
    let has_more = snapshots.len() as u64 > PAGE;
    snapshots.truncate(PAGE as usize);

    Ok(Json(json!({ "snapshots": snapshots, "has_more": has_more })))
}

/// Stores the elements the member sees, which can include collaborators' edits that haven't reached the server yet.
pub async fn store(
    board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<NewSnapshot>,
) -> laravel::Result<Json<Value>> {
    board.authorize(&user, Role::Editor).await?;

    if board.snapshots().count().await? >= MAX_PER_BOARD {
        laravel::validation::invalid!("name" => "This board has 200 snapshots. Delete an old one to save another.");
    }

    let elements = match elements::validated(input.elements) {
        Ok(elements) => elements,
        Err((key, message)) => laravel::validation::invalid!(format!("elements.{key}") => message),
    };

    let snapshot = create!(Snapshot {
        board: &board,
        user: &user,
        name: &input.name,
        elements,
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
    board.authorize(&user, Role::Viewer).await?;

    Ok(Json(json!({ "elements": snapshot.elements })))
}

pub async fn destroy(
    board: Board,
    snapshot: Snapshot,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<NoContent> {
    board.authorize(&user, Role::Editor).await?;
    laravel::abort_unless(snapshot.user_id == user.id || board.is_owned_by(&user), 403)?;

    snapshot.delete().await?;

    Ok(NoContent)
}
