use laravel::db;
use laravel::model::{BelongsTo, BelongsToMany, HasMany, join_row, joined, model};
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::models::{Comment, User};

/// What a member may do on a board, from least to most; the board's owner is always an editor...
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Viewer,
    Commenter,
    Editor,
}

#[join_row(table = "board_user")]
pub struct Membership {
    #[default]
    pub role: Role,
}

#[model]
pub struct Board {
    pub id: u64,
    pub user_id: u64,
    pub name: String,
    #[default]
    pub elements: Value,
    #[serde(skip)]
    pub share_token: String,
    #[default]
    pub invite_role: Role,
    #[serde(skip)]
    pub public_token: Option<String>,
    /// Part of the realtime channel name; bumped on removals so removed members lose their open subscription...
    #[default]
    #[serde(skip)]
    pub channel_epoch: u64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
    #[belongs_to_many(related_join_key = "user_id")]
    pub members: BelongsToMany<User, Membership>,
    #[has_many]
    pub comments: HasMany<Comment>,
}

impl Board {
    pub async fn has_member(&self, user: &User) -> laravel::Result<bool> {
        self.members().query().filter(User::id.eq(user.id)).exists().await
    }

    pub async fn role_of(&self, user: &User) -> laravel::Result<Option<Role>> {
        Ok(self
            .members()
            .joined()
            .find(user.id)
            .await?
            .map(|member| member.join.role))
    }

    /// Hides the board from non-members and forbids members whose role is below `needed`...
    pub async fn authorize(&self, user: &User, needed: Role) -> laravel::Result<Role> {
        let role = self.role_of(user).await?.or_abort(404)?;
        laravel::abort_unless(role >= needed, 403)?;

        Ok(role)
    }

    pub async fn authorize_member(&self, user: &User) -> laravel::Result<()> {
        self.authorize(user, Role::Viewer).await.map(|_| ())
    }

    pub fn authorize_owner(&self, user: &User) -> laravel::Result<()> {
        laravel::abort_unless(self.is_owned_by(user), 403)
    }

    pub fn channel(&self) -> String {
        format!("boards.{}.{}", self.id, self.channel_epoch)
    }

    pub fn is_owned_by(&self, user: &User) -> bool {
        self.user_id == user.id
    }

    pub async fn add_member(&self, user: &User, role: Role) -> laravel::Result<()> {
        self.members().attach((user, joined!(Membership { role }))).await?;

        Ok(())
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
