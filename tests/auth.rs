use app::models::User;
use laravel::testing::prelude::*;

#[laravel::test]
async fn people_can_register_and_land_on_their_boards(app: Application) -> laravel::Result<()> {
    app.post("/register")
        .form([
            ("name", "Ada Lovelace"),
            ("email", "Ada@Example.com"),
            ("password", "a-long-secure-password"),
            ("password_confirmation", "a-long-secure-password"),
        ])
        .await
        .assert_redirect_to("/boards");

    app.assert_database_has("users", json!({ "email": "ada@example.com" }))
        .await;

    Ok(())
}

#[laravel::test]
async fn users_can_log_in(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_redirect_to("/boards");

    Ok(())
}

#[laravel::test]
async fn wrong_passwords_are_rejected(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "nope")])
        .await
        .assert_invalid(&["email"]);

    Ok(())
}
