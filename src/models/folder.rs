use laravel::model::{BelongsTo, BelongsToMany, model};
use laravel::time::Timestamp;

use crate::models::{Board, User};

#[model]
pub struct Folder {
    pub id: u64,
    pub user_id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
    #[belongs_to_many(table = "board_user")]
    pub boards: BelongsToMany<Board>,
}

impl Folder {
    pub fn authorize_owner(&self, user: &User) -> laravel::Result<()> {
        laravel::abort_unless(self.user_id == user.id, 404)
    }
}
