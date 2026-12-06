use laravel::broadcast;
use laravel::model::{joined, update};
use laravel::prelude::*;
use laravel::str;

use crate::events::MembershipChanged;
use crate::http::handlers::boards;
use crate::models::{Board, Membership, Role, User};

#[laravel::input]
#[validate(authenticated)]
pub struct MemberRole {
    pub role: Role,
}

pub async fn update(
    mut board: Board,
    member: User,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<MemberRole>,
) -> laravel::Result<Redirect> {
    board.authorize_owner(&user).await?;
    laravel::abort_if(board.is_owned_by(&member), 403)?;
    let current = board.role_of(&member).await?.or_abort(404)?;

    board
        .members()
        .update_join_row(&member, joined!(Membership { role: input.role }))
        .await?;

    announce(&board, &member, Some(input.role)).await?;

    // They still hold the invite link, which would let them leave and rejoin with its role...
    if input.role < current {
        update!(board {
            share_token: str::random(40)
        })
        .await?;
    }

    Ok(Redirect::back())
}

/// The owner removes someone, or a member leaves on their own...
pub async fn destroy(
    mut board: Board,
    member: User,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<Redirect> {
    board.authorize(&user, Role::Viewer).await?;
    laravel::abort_unless(board.is_owned_by(&user) || member.id == user.id, 403)?;
    laravel::abort_if(board.is_owned_by(&member), 403)?;

    board.members().detach(&member).await?;

    // Move the board to a channel the removed member can't join, then tell everyone on the old one to follow...
    let old_epoch = board.channel_epoch;
    let channel_epoch = old_epoch + 1;

    if member.id == user.id {
        update!(board { channel_epoch }).await?;
    } else {
        // Someone the owner removed must not walk back in with the invite link they joined through...
        update!(board {
            channel_epoch,
            share_token: str::random(40),
        })
        .await?;
    }

    announce_on(old_epoch, &board, &member, None).await?;

    if member.id == user.id {
        return Ok(redirect!(boards::index));
    }

    Ok(Redirect::back())
}

pub async fn announce(board: &Board, member: &User, role: Option<Role>) -> laravel::Result<()> {
    announce_on(board.channel_epoch, board, member, role).await
}

async fn announce_on(channel_epoch: u64, board: &Board, member: &User, role: Option<Role>) -> laravel::Result<()> {
    broadcast::event(MembershipChanged {
        board_id: board.id,
        channel_epoch,
        user_id: member.id,
        role,
    })
    .await?;

    Ok(())
}
