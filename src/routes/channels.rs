use laravel::broadcast::{Channels, Member};
use laravel::prelude::*;
use serde_json::json;

use crate::models::{Board, User};

pub fn routes(channel: &mut Channels) {
    channel.presence("boards.{board}", board);
}

async fn board(board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Option<Member>> {
    let Some(role) = board.role_of(&user).await? else {
        return Ok(None);
    };

    // Reverb stamps each whisper with this signed id, so collaborators can check the sender's role...
    Ok(Some(Member::new(
        user.id.to_string(),
        json!({ "id": user.id, "name": user.name, "role": role }),
    )?))
}
