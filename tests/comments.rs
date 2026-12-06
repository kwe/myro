mod support;

use app::events::{CommentDeleted, CommentPosted};
use app::models::{Comment, User};
use laravel::broadcast;
use laravel::testing::prelude::*;

use support::board_for;

#[laravel::test]
async fn members_can_comment_on_an_element(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let broadcasts = broadcast::fake();

    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&user)
        .json(json!({ "element_id": "a", "body": "Should this be split?" }))
        .await
        .assert_redirect();

    app.assert_database_has(
        "comments",
        json!({ "board_id": board.id, "user_id": user.id, "element_id": "a", "body": "Should this be split?" }),
    )
    .await;

    broadcasts.assert_broadcasted_where::<CommentPosted>(|event| {
        event.channels == [format!("presence-boards.{}.0", board.id)]
            && event.payload["comment"]["user"]["name"] == user.name.as_str()
    });

    Ok(())
}

#[laravel::test]
async fn comments_need_a_body(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&user)
        .json(json!({ "body": "" }))
        .await
        .assert_invalid(&["body"]);

    Ok(())
}

#[laravel::test]
async fn non_members_cannot_comment(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let board = board_for(&owner).await?;

    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&stranger)
        .json(json!({ "body": "hi" }))
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn authors_can_delete_their_comments_but_others_cannot(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let author = User::factory().create().await?;
    let other = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board.members().attach([&author, &other]).await?;
    let broadcasts = broadcast::fake();

    let comment = laravel::model::create!(Comment {
        board: &board,
        user: &author,
        body: "note"
    })
    .await?;
    let url = format!("/boards/{}/comments/{}", board.id, comment.id);

    app.delete(&url).acting_as(&other).await.assert_forbidden();
    app.delete(&url).acting_as(&author).await.assert_redirect();

    app.assert_database_missing("comments", json!({ "id": comment.id }))
        .await;
    broadcasts.assert_broadcasted::<CommentDeleted>();

    Ok(())
}
