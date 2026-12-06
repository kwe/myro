use laravel::db;
use laravel::model::{BelongsTo, BelongsToMany, HasMany, model};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::models::{Comment, Snapshot, User};

#[model]
pub struct Board {
    pub id: u64,
    pub user_id: u64,
    pub name: String,
    #[default]
    pub elements: Value,
    #[serde(skip)]
    pub share_token: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
    #[belongs_to_many(table = "board_user", related_join_key = "user_id")]
    pub members: BelongsToMany<User>,
    #[has_many]
    pub comments: HasMany<Comment>,
    #[has_many]
    pub snapshots: HasMany<Snapshot>,
}

impl Board {
    pub async fn has_member(&self, user: &User) -> laravel::Result<bool> {
        self.members().query().filter(User::id.eq(user.id)).exists().await
    }

    pub async fn authorize_member(&self, user: &User) -> laravel::Result<()> {
        laravel::abort_unless(self.has_member(user).await?, 404)
    }

    pub fn is_owned_by(&self, user: &User) -> bool {
        self.user_id == user.id
    }

    /// Merges element changes in SQL so collaborators editing different elements never overwrite each other...
    pub async fn apply_changes(&self, upserts: &Value, deletes: &[String]) -> laravel::Result<()> {
        let id = self.id;
        let deletes = Value::from(deletes.to_vec());

        db::query!(
            "UPDATE boards
             SET elements = (elements || {upserts}::jsonb) - ARRAY(SELECT jsonb_array_elements_text({deletes}::jsonb)),
                 updated_at = NOW()
             WHERE id = {id}"
        )
        .update()
        .await?;

        Ok(())
    }
}
