use laravel::model::joined;
use laravel::prelude::*;
use laravel::time::Timestamp;

use crate::models::{Board, Membership, Role, User};

pub async fn store(board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    board.authorize(&user, Role::Viewer).await?;

    user.boards()
        .update_join_row(
            &board,
            joined!(Membership {
                favorited_at: laravel::now()
            }),
        )
        .await?;

    Ok(Redirect::back())
}

pub async fn destroy(board: Board, Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    board.authorize(&user, Role::Viewer).await?;

    user.boards()
        .update_join_row(
            &board,
            joined!(Membership {
                favorited_at: None::<Timestamp>
            }),
        )
        .await?;

    Ok(Redirect::back())
}
