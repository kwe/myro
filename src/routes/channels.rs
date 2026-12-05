use laravel::broadcast::{Channels, Member};
use laravel::prelude::*;
use serde_json::json;

use crate::models::{Board, User};

pub fn routes(channel: &mut Channels) {
    channel.presence("boards.{board}", board);
}

async fn board(board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Option<Member>> {
    if !board.has_member(&user).await? {
        return Ok(None);
    }

    Ok(Some(Member::new(
        user.id.to_string(),
        json!({ "id": user.id, "name": user.name }),
    )?))
}
