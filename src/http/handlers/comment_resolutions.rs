use laravel::broadcast;
use laravel::model::update;
use laravel::prelude::*;

use crate::events::CommentUpdated;
use crate::models::{Board, Comment, Role, User};

pub async fn store(
    board: Board,
    comment: Comment,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<Redirect> {
    resolve(board, comment, &user, Some(&user)).await
}

pub async fn destroy(
    board: Board,
    comment: Comment,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<Redirect> {
    resolve(board, comment, &user, None).await
}

async fn resolve(
    board: Board,
    mut comment: Comment,
    user: &User,
    resolver: Option<&User>,
) -> laravel::Result<Redirect> {
    board.authorize(user, Role::Commenter).await?;
    laravel::abort_if(comment.is_reply(), 404)?;

    update!(comment {
        resolved_at: resolver.map(|_| laravel::now().timestamp()),
        resolved_by_id: resolver.map(|resolver| resolver.id),
    })
    .await?;

    let comment = Comment::query()
        .with(Comment::user)
        .with(Comment::resolved_by)
        .find_or_fail(comment.id)
        .await?;

    broadcast::event(CommentUpdated {
        board_id: board.id,
        channel_epoch: board.channel_epoch,
        comment,
    })
    .to_others()
    .await?;

    Ok(Redirect::back())
}
