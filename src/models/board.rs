use laravel::db::{self, Json, Raw};
use laravel::model::{BelongsTo, BelongsToMany, HasMany, join_row, joined, model};
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::models::{Comment, Snapshot, User};
use crate::support::mentions;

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
    pub folder_id: Option<u64>,
    pub favorited_at: Option<Timestamp>,
}

#[model]
pub struct Board {
    pub id: u64,
    pub user_id: u64,
    pub name: String,
    #[default]
    pub elements: Value,
    #[default]
    pub tags: Json<Vec<String>>,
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
    #[has_many]
    pub snapshots: HasMany<Snapshot>,
}

impl Board {
    /// Boards whose name, tags, or any shape text or connector label contains the term...
    pub fn matching(term: &str) -> Raw {
        let pattern = format!("%{}%", escape_like(term));

        db::raw!(
            "(boards.name ILIKE {pattern}
              OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(boards.tags) AS tag WHERE tag ILIKE {pattern})
              OR EXISTS (SELECT 1 FROM jsonb_each(boards.elements) AS element(id, body)
                         WHERE element.body->>'text' ILIKE {pattern} OR element.body->>'label' ILIKE {pattern}))"
        )
    }

    pub fn element_count(&self) -> usize {
        self.elements.as_object().map_or(0, |elements| elements.len())
    }

    /// Shape text and connector labels containing the term, for showing why a board matched a search...
    pub fn texts_matching(&self, term: &str, limit: usize) -> Vec<String> {
        let needle = term.trim().to_lowercase();

        if needle.is_empty() {
            return Vec::new();
        }

        self.elements
            .as_object()
            .into_iter()
            .flat_map(|elements| elements.values())
            .filter_map(|element| element.get("text").or_else(|| element.get("label"))?.as_str())
            .filter(|text| text.to_lowercase().contains(&needle))
            .take(limit)
            .map(String::from)
            .collect()
    }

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

    /// Owner-only actions: non-members still get a 404, other members a 403...
    pub async fn authorize_owner(&self, user: &User) -> laravel::Result<()> {
        self.authorize(user, Role::Viewer).await?;
        laravel::abort_unless(self.is_owned_by(user), 403)
    }

    pub fn channel(&self) -> String {
        format!("boards.{}.{}", self.id, self.channel_epoch)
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

fn escape_like(term: &str) -> String {
    term.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_")
}
