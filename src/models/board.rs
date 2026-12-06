use laravel::db;
use laravel::model::{BelongsTo, BelongsToMany, HasMany, model};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::models::{Comment, User};
use crate::support::mentions;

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
}

impl Board {
    pub async fn has_member(&self, user: &User) -> laravel::Result<bool> {
        self.members().query().filter(User::id.eq(user.id)).exists().await
    }

    pub async fn authorize_member(&self, user: &User) -> laravel::Result<()> {
        laravel::abort_unless(self.has_member(user).await?, 404)
    }

    /// The top-level comment on this board that starts the thread with the given id.
    pub async fn thread(&self, comment_id: u64) -> laravel::Result<Option<Comment>> {
        Comment::query()
            .filter(Comment::id.eq(comment_id) & Comment::board_id.eq(self.id) & Comment::parent_id.is_null())
            .first()
            .await
    }

    /// The members, other than `except`, whose `@Name` appears in `body`.
    pub async fn mentioned_member_ids(&self, body: &str, except: &User) -> laravel::Result<Vec<u64>> {
        let members = self.members().query().filter(User::id.ne(except.id)).get().await?;

        Ok(mentions::mentioned_in(
            body,
            members.iter().map(|member| (member.id, member.name.as_str())),
        ))
    }

    /// The ids in `user_ids` that belong to members of this board, leaving out `except`.
    pub async fn member_ids_among(&self, user_ids: &[u64], except: &User) -> laravel::Result<Vec<u64>> {
        let members = self
            .members()
            .query()
            .filter(User::id.is_in(user_ids) & User::id.ne(except.id))
            .get()
            .await?;

        Ok(members.into_iter().map(|member| member.id).collect())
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
