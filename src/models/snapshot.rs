use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::models::{Board, User};

/// A named copy of a board's elements that members can restore later.
#[model]
pub struct Snapshot {
    pub id: u64,
    pub board_id: u64,
    pub user_id: u64,
    pub name: String,
    #[serde(skip)]
    pub elements: Value,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub board: BelongsTo<Board>,
    #[belongs_to]
    pub user: BelongsTo<User>,
}
