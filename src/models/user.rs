use laravel::auth::{Authenticatable, RememberToken};
use laravel::db;
use laravel::hash::PasswordHash;
use laravel::model::{BelongsToMany, Faker, HasMany, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::{Board, Folder, Membership};

#[model]
#[derive(Authenticatable)]
pub struct User {
    pub id: u64,
    pub name: String,
    pub email: String,
    pub email_verified_at: Option<Timestamp>,
    #[serde(skip)]
    pub password: PasswordHash,
    #[serde(skip)]
    pub remember_token: Option<RememberToken>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to_many]
    pub boards: BelongsToMany<Board, Membership>,
    #[has_many]
    pub folders: HasMany<Folder>,
}

impl User {
    /// Every distinct tag across the boards this user belongs to...
    pub async fn board_tags(&self) -> laravel::Result<Vec<String>> {
        let id = self.id;

        db::query!(
            "SELECT DISTINCT tag
             FROM board_user
             JOIN boards ON boards.id = board_user.board_id
             CROSS JOIN jsonb_array_elements_text(boards.tags) AS tag
             WHERE board_user.user_id = {id}
             ORDER BY tag"
        )
        .select_as::<String>()
        .await
    }
}

#[factory(User)]
pub struct UserFactory;

impl UserFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<User> {
        create!(User {
            name: fake.name(),
            email: fake.unique().email(),
            email_verified_at: laravel::now(),
            password: "password",
        })
    }

    pub fn unverified(self) -> Self {
        self.state(|user, _| user.email_verified_at(None::<Timestamp>))
    }
}
