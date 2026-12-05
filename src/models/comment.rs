use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::{Board, User};

#[model]
pub struct Comment {
    pub id: u64,
    pub board_id: u64,
    pub user_id: u64,
    pub element_id: Option<String>,
    pub body: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub board: BelongsTo<Board>,
    #[belongs_to]
    pub user: BelongsTo<User>,
}
