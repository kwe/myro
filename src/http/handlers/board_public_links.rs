use laravel::model::update;
use laravel::prelude::*;
use laravel::str;

use crate::models::{Board, User};

/// Turns on the board's read-only public link, or replaces it so the old link stops working...
pub async fn store(mut board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    board.authorize_member(&user).await?;
    board.authorize_owner(&user)?;

    update!(board {
        public_token: Some(str::random(40))
    })
    .await?;

    Ok(Redirect::back())
}

pub async fn destroy(mut board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    board.authorize_member(&user).await?;
    board.authorize_owner(&user)?;

    update!(board {
        public_token: None::<String>
    })
    .await?;

    Ok(Redirect::back())
}
