use laravel::broadcast;
use laravel::model::create;
use laravel::prelude::*;
use laravel::rate_limit::{self, Limit};
use laravel::validation::invalid;

use crate::events::{CommentDeleted, CommentPosted};
use crate::models::{Board, Comment, Notification, NotificationKind, Role, User};

#[laravel::input]
#[validate(authenticated)]
pub struct NewComment {
    #[validate(max_length(64))]
    pub element_id: Option<String>,
    pub parent_id: Option<u64>,
    #[validate(required, max_length(5000))]
    pub body: String,
}

pub async fn store(
    board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<NewComment>,
) -> laravel::Result<Redirect> {
    board.authorize(&user, Role::Commenter).await?;
    rate_limit::attempt(&format!("comments:{}", user.id), Limit::per_minute(30)).await??;

    let parent = match input.parent_id {
        Some(parent_id) => match board.thread(parent_id).await? {
            Some(parent) => Some(parent),
            None => invalid!(parent_id => "That thread no longer exists."),
        },
        None => None,
    };

    let mentioned = board.mentioned_member_ids(&input.body, &user).await?;

    let comment = create!(Comment {
        board: &board,
        user: &user,
        parent_id: parent.as_ref().map(|parent| parent.id),
        element_id: parent
            .as_ref()
            .map_or(input.element_id, |parent| parent.element_id.clone()),
        body: input.body,
    })
    .await?;

    Notification::deliver(NotificationKind::Mention, &comment, &user, &mentioned).await?;

    if let Some(parent) = &parent {
        let participants = parent.thread_participant_ids().await?;
        let participants: Vec<u64> = board
            .member_ids_among(&participants, &user)
            .await?
            .into_iter()
            .filter(|id| !mentioned.contains(id))
            .collect();

        Notification::deliver(NotificationKind::Reply, &comment, &user, &participants).await?;
    }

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
