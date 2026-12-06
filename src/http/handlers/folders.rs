use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::{Rule, Rules, ValidatesRequest};

use crate::models::{Folder, User};

#[laravel::input(fills = Folder)]
pub struct FolderForm {
    #[validate(required, max_length(60))]
    pub name: String,
}

impl ValidatesRequest for FolderForm {
    async fn authorize(request: &Request) -> laravel::Result<bool> {
        request.authenticated().await
    }

    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let user: User = request.user().await?.or_abort(401)?;
        let unique = Rule::unique(Folder::name).filter(Folder::user_id.eq(user.id));

        let unique = match request.route("folder").and_then(|id| id.parse::<u64>().ok()) {
            Some(folder) => unique.ignore(folder),
            None => unique,
        };

        Ok(rules.field("name", [unique]))
    }
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<FolderForm>,
) -> laravel::Result<Redirect> {
    create!(Folder { user: &user, ..input }).await?;

    Ok(Redirect::back())
}

pub async fn update(
    mut folder: Folder,
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<FolderForm>,
) -> laravel::Result<Redirect> {
    folder.authorize_owner(&user)?;

    update!(folder { ..input }).await?;

    Ok(Redirect::back())
}

pub async fn destroy(folder: Folder, Authenticated(user): Authenticated<User>) -> laravel::Result<Redirect> {
    folder.authorize_owner(&user)?;

    folder.delete().await?;

    Ok(redirect!(crate::http::handlers::boards::index))
}
