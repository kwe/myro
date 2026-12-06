use laravel::db::Json;
use laravel::model::update;
use laravel::prelude::*;

use crate::models::{Board, Role, User};

#[laravel::input]
#[validate(authenticated)]
pub struct BoardTags {
    #[serde(default)]
    #[validate(
        max_items(10).message("A board can have at most :max tags."),
        each(
            required.message("Tags can't be blank."),
            max_length(30).message("Tags must be at most :max characters."),
        ),
    )]
    pub tags: Vec<String>,
}

pub async fn update(
    mut board: Board,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<BoardTags>,
) -> laravel::Result<Redirect> {
    board.authorize(&user, Role::Editor).await?;

    let mut tags: Vec<String> = input.tags.iter().map(|tag| tag.trim().to_lowercase()).collect();
    tags.sort();
    tags.dedup();

    update!(board { tags: Json(tags) }).await?;

    Ok(Redirect::back())
}
