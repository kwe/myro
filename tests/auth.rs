use app::models::{Board, User};
use laravel::model::create;
use laravel::str;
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

#[laravel::test]
async fn repeated_wrong_passwords_lock_the_login_for_a_while(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    for _ in 0..5 {
        app.post("/login")
            .form([("email", user.email.as_str()), ("password", "nope")])
            .await
            .assert_invalid(&["email"]);
    }

    // Even the right password has to wait...
    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_invalid(&["email"]);

    Ok(())
}

#[laravel::test]
async fn signing_up_from_an_invite_link_joins_the_board(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = create!(Board {
        user: &owner,
        name: "Shared",
        share_token: str::random(40)
    })
    .await?;
    let invite = format!("/invites/{}", board.share_token);

    let visit = app.get(&invite).await;
    visit.assert_redirect_to("/login");

    let signup = app
        .post("/register")
        .with_cookies_from(&visit)
        .form([
            ("name", "Grace Hopper"),
            ("email", "grace@example.com"),
            ("password", "a-long-secure-password"),
            ("password_confirmation", "a-long-secure-password"),
        ])
        .await;
    signup.assert_redirect_to(&invite);

    app.get(&invite)
        .with_cookies_from(&signup)
        .await
        .assert_redirect_to(format!("/boards/{}", board.id));

    Ok(())
}
