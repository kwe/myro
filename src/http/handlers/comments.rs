use laravel::broadcast;
use laravel::model::create;
use laravel::prelude::*;

use crate::events::{CommentDeleted, CommentPosted};
use crate::models::{Board, Comment, Role, User};

#[laravel::input(fills = Comment)]
#[validate(authenticated)]
pub struct NewComment {
    #[validate(max_length(64))]
    pub element_id: Option<String>,
    #[validate(required, max_length(5000))]
    pub body: String,
}

pub async fn store(
    board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<NewComment>,
) -> laravel::Result<Redirect> {
    board.authorize(&user, Role::Commenter).await?;

    let comment = create!(Comment {
        board: &board,
        user: &user,
        ..input
    })
    .await?;
    let comment = Comment::query().with(Comment::user).find_or_fail(comment.id).await?;

    broadcast::event(CommentPosted {
        board_id: board.id,
        channel_epoch: board.channel_epoch,
        comment,
    })
    .to_others()
    .await?;

    Ok(Redirect::back())
}

pub async fn destroy(
    board: Board,
    comment: Comment,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<Redirect> {
    board.authorize(&user, Role::Viewer).await?;
    laravel::abort_unless(comment.user_id == user.id || board.is_owned_by(&user), 403)?;

    let comment_id = comment.id;
    comment.delete().await?;

    broadcast::event(CommentDeleted {
        board_id: board.id,
        channel_epoch: board.channel_epoch,
        comment_id,
    })
    .to_others()
    .await?;

    Ok(Redirect::back())
}
