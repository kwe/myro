use laravel::model::update;
use laravel::prelude::*;

use crate::http::handlers::boards;
use crate::models::{Notification, User};

/// Marks the notification read and opens its comment on the board.
pub async fn update(
    mut notification: Notification,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<Redirect> {
    laravel::abort_unless(notification.user_id == user.id, 404)?;

    if notification.read_at.is_none() {
        update!(notification {
            read_at: laravel::now()
        })
        .await?;
    }

    Ok(redirect!(
        boards::show,
        board = notification.board_id,
        comment = notification.comment_id
    ))
}
