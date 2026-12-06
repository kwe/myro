use laravel::broadcast::{Channels, Member};
use laravel::prelude::*;
use serde::Deserialize;
use serde_json::json;

use crate::models::{Board, User};

pub fn routes(channel: &mut Channels) {
    channel.presence("boards.{board}.{epoch}", board);
    channel.private("users.{user}", user);
}

#[derive(Deserialize)]
struct BoardChannel {
    epoch: u64,
}

/// A stale epoch is refused so someone removed from the board can't rejoin the channel it used before...
async fn board(
    board: Board,
    Params(channel): Params<BoardChannel>,
    Authenticated(user): Authenticated<User>,
) -> laravel::Result<Option<Member>> {
    if channel.epoch != board.channel_epoch {
        return Ok(None);
    }

    let Some(role) = board.role_of(&user).await? else {
        return Ok(None);
    };

    // Reverb stamps each whisper with this signed id, so collaborators can check the sender's role...
    Ok(Some(Member::new(
        user.id.to_string(),
        json!({ "id": user.id, "name": user.name, "role": role }),
    )?))
}

async fn user(user: User, Authenticated(me): Authenticated<User>) -> bool {
    user.id == me.id
}
