use laravel::broadcast;
use laravel::db;
use laravel::model::{BelongsTo, create, model};
use laravel::prelude::*;
use laravel::time::Timestamp;
use serde::{Deserialize, Serialize};

use crate::events::NotificationCreated;
use crate::models::{Comment, User};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum)]
#[serde(rename_all = "snake_case")]
pub enum NotificationKind {
    Mention,
    Reply,
}

/// An in-app notification telling a board member someone mentioned them or replied in their thread.
#[model]
pub struct Notification {
    pub id: u64,
    pub user_id: u64,
    pub actor_id: u64,
    pub board_id: u64,
    pub comment_id: u64,
    pub kind: NotificationKind,
    pub read_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
    #[belongs_to]
    pub actor: BelongsTo<User>,
    #[belongs_to]
    pub comment: BelongsTo<Comment>,
}

/// A notification as the bell lists it, with just enough of the board and comment to describe it.
#[derive(Debug, Serialize, db::FromRow)]
pub struct NotificationItem {
    pub id: u64,
    pub kind: String,
    pub read_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub board_id: u64,
    pub board_name: String,
    pub comment_id: u64,
    pub excerpt: String,
    pub actor_id: u64,
    pub actor_name: String,
}

impl Notification {
    pub async fn deliver(
        kind: NotificationKind,
        comment: &Comment,
        actor: &User,
        recipients: &[u64],
    ) -> laravel::Result<()> {
        for &user_id in recipients {
            let notification = create!(Notification {
                user_id,
                actor_id: actor.id,
                board_id: comment.board_id,
                comment_id: comment.id,
                kind,
            })
            .await?;

            broadcast::event(NotificationCreated {
                user_id,
                notification_id: notification.id,
            })
            .await?;
        }

        Ok(())
    }

    pub async fn recent_for(user: &User) -> laravel::Result<Vec<NotificationItem>> {
        let user_id = user.id;

        db::query!(
            "SELECT n.id, n.kind, n.read_at, n.created_at, n.board_id, b.name AS board_name,
                    n.comment_id, LEFT(c.body, 140) AS excerpt, n.actor_id, a.name AS actor_name
             FROM notifications n
             JOIN boards b ON b.id = n.board_id
             JOIN comments c ON c.id = n.comment_id
             JOIN users a ON a.id = n.actor_id
             JOIN board_user m ON m.board_id = n.board_id AND m.user_id = n.user_id
             WHERE n.user_id = {user_id}
             ORDER BY n.created_at DESC, n.id DESC
             LIMIT 20"
        )
        .select_as()
        .await
    }

    /// Counts unread notifications on boards the user can still open.
    pub async fn unread_count_for(user: &User) -> laravel::Result<u64> {
        let user_id = user.id;

        let count = db::query!(
            "SELECT COUNT(*) FROM notifications n
             JOIN board_user m ON m.board_id = n.board_id AND m.user_id = n.user_id
             WHERE n.user_id = {user_id} AND n.read_at IS NULL"
        )
        .scalar::<i64>()
        .await?
        .unwrap_or(0);

        Ok(count as u64)
    }
}
