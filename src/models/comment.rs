use laravel::model::{BelongsTo, model};
use laravel::time::Timestamp;

use crate::models::{Board, User};

#[model]
pub struct Comment {
    pub id: u64,
    pub board_id: u64,
    pub user_id: u64,
    pub parent_id: Option<u64>,
    pub element_id: Option<String>,
    pub body: String,
    pub resolved_at: Option<Timestamp>,
    pub resolved_by_id: Option<u64>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub board: BelongsTo<Board>,
    #[belongs_to]
    pub user: BelongsTo<User>,
    #[belongs_to]
    pub resolved_by: BelongsTo<Option<User>>,
}

impl Comment {
    pub fn is_reply(&self) -> bool {
        self.parent_id.is_some()
    }

    /// Everyone who has written in the thread, so a reply can notify them...
    pub async fn thread_participant_ids(&self) -> laravel::Result<Vec<u64>> {
        let thread = Comment::query()
            .filter(Comment::id.eq(self.id) | Comment::parent_id.eq(self.id))
            .get()
            .await?;

        Ok(thread.into_iter().map(|comment| comment.user_id).collect())
    }
}
