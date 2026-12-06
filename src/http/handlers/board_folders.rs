use laravel::model::joined;
use laravel::prelude::*;
use laravel::validation::{Rule, Rules, ValidatesRequest};

use crate::models::{Board, Folder, Membership, Role, User};

#[laravel::input]
pub struct MoveBoard {
    pub folder_id: Option<u64>,
}

impl ValidatesRequest for MoveBoard {
    async fn authorize(request: &Request) -> laravel::Result<bool> {
        request.authenticated().await
    }

    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let user: User = request.user().await?.or_abort(401)?;

        Ok(rules.field(
            "folder_id",
            [Rule::exists(Folder::id).filter(Folder::user_id.eq(user.id))],
        ))
    }
}

pub async fn update(
    board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<MoveBoard>,
) -> laravel::Result<Redirect> {
    board.authorize(&user, Role::Viewer).await?;

    user.boards()
        .update_join_row(
            &board,
            joined!(Membership {
                folder_id: input.folder_id
            }),
        )
        .await?;

    Ok(Redirect::back())
}
