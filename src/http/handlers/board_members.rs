use laravel::broadcast;
use laravel::model::joined;
use laravel::prelude::*;

use crate::events::MembershipChanged;
use crate::http::handlers::boards;
use crate::models::{Board, Membership, Role, User};

#[laravel::input]
#[validate(authenticated)]
pub struct MemberRole {
    pub role: Role,
}

pub async fn update(
    board: Board,
    member: User,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<MemberRole>,
) -> laravel::Result<Redirect> {
    board.authorize_member(&user).await?;
    board.authorize_owner(&user)?;
    laravel::abort_if(board.is_owned_by(&member), 403)?;
    laravel::abort_unless(board.has_member(&member).await?, 404)?;

    board
        .members()
        .update_join_row(&member, joined!(Membership { role: input.role }))
        .await?;

    announce(&board, &member, Some(input.role)).await?;

    Ok(Redirect::back())
}

/// The owner removes someone, or a member leaves on their own...
pub async fn destroy(
    board: Board,
    member: User,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<Redirect> {
    board.authorize_member(&user).await?;
    laravel::abort_unless(board.is_owned_by(&user) || member.id == user.id, 403)?;
    laravel::abort_if(board.is_owned_by(&member), 403)?;

    board.members().detach(&member).await?;

    announce(&board, &member, None).await?;

    if member.id == user.id {
        return Ok(redirect!(boards::index));
    }

    Ok(Redirect::back())
}

pub async fn announce(board: &Board, member: &User, role: Option<Role>) -> laravel::Result<()> {
    broadcast::event(MembershipChanged {
        board_id: board.id,
        user_id: member.id,
        role,
    })
    .await?;

    Ok(())
}
