mod support;

use app::events::{CommentPosted, CommentUpdated};
use app::models::{Comment, Notification, NotificationKind, Role, User};
use laravel::broadcast;
use laravel::model::create;
use laravel::testing::prelude::*;

use support::{board_for, member_of};

#[laravel::test]
async fn members_can_reply_to_a_thread(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let teammate = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board.add_member(&teammate, Role::Commenter).await?;
    let broadcasts = broadcast::fake();

    let thread = create!(Comment {
        board: &board,
        user: &owner,
        element_id: "a",
        body: "Split this?"
    })
    .await?;

    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&teammate)
        .json(json!({ "parent_id": thread.id, "body": "Yes, by region" }))
        .await
        .assert_redirect();

    app.assert_database_has(
        "comments",
        json!({ "parent_id": thread.id, "user_id": teammate.id, "element_id": "a", "body": "Yes, by region" }),
    )
    .await;

    broadcasts.assert_broadcasted_where::<CommentPosted>(|event| event.payload["comment"]["parent_id"] == thread.id);

    Ok(())
}

#[laravel::test]
async fn replies_cannot_target_another_boards_thread_or_a_reply(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let other_board = board_for(&user).await?;

    let foreign = create!(Comment {
        board: &other_board,
        user: &user,
        body: "elsewhere"
    })
    .await?;
    let thread = create!(Comment {
        board: &board,
        user: &user,
        body: "here"
    })
    .await?;
    let reply = create!(Comment {
        board: &board,
        user: &user,
        parent_id: thread.id,
        body: "reply"
    })
    .await?;

    for parent_id in [foreign.id, reply.id] {
        app.post(format!("/boards/{}/comments", board.id))
            .acting_as(&user)
            .json(json!({ "parent_id": parent_id, "body": "hi" }))
            .await
            .assert_invalid(&["parent_id"]);
    }

    Ok(())
}

#[laravel::test]
async fn mentioning_members_notifies_them(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let teammate = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board.add_member(&teammate, Role::Commenter).await?;

    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&owner)
        .json(json!({
            "body": format!("@{} and @{} and @{}, can you check this?", teammate.name, stranger.name, owner.name),
        }))
        .await
        .assert_redirect();

    app.assert_database_has(
        "notifications",
        json!({ "user_id": teammate.id, "actor_id": owner.id, "board_id": board.id, "kind": "mention" }),
    )
    .await;
    app.assert_database_missing("notifications", json!({ "user_id": stranger.id }))
        .await;
    app.assert_database_missing("notifications", json!({ "user_id": owner.id }))
        .await;

    Ok(())
}

#[laravel::test]
async fn replies_notify_everyone_else_in_the_thread_once(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let first = User::factory().create().await?;
    let second = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board.add_member(&first, Role::Commenter).await?;
    board.add_member(&second, Role::Commenter).await?;

    let thread = create!(Comment {
        board: &board,
        user: &owner,
        body: "Thoughts?"
    })
    .await?;
    create!(Comment {
        board: &board,
        user: &first,
        parent_id: thread.id,
        body: "Looks good"
    })
    .await?;

    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&second)
        .json(json!({
            "parent_id": thread.id,
            "body": format!("Agreed @{}", first.name),
        }))
        .await
        .assert_redirect();

    let notifications = Notification::query().get().await?;
    let kinds: Vec<(u64, NotificationKind)> = notifications.iter().map(|n| (n.user_id, n.kind)).collect();

    assert_eq!(notifications.len(), 2);
    assert!(kinds.contains(&(first.id, NotificationKind::Mention)));
    assert!(kinds.contains(&(owner.id, NotificationKind::Reply)));

    Ok(())
}

#[laravel::test]
async fn members_can_resolve_and_reopen_threads(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let teammate = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board.add_member(&teammate, Role::Commenter).await?;
    let broadcasts = broadcast::fake();

    let thread = create!(Comment {
        board: &board,
        user: &owner,
        body: "Rename the queue"
    })
    .await?;
    let url = format!("/boards/{}/comments/{}/resolution", board.id, thread.id);

    app.post(&url).acting_as(&teammate).await.assert_redirect();

    let resolved = Comment::find_or_fail(thread.id).await?;
    assert!(resolved.resolved_at.is_some());
    assert_eq!(resolved.resolved_by_id, Some(teammate.id));
    broadcasts.assert_broadcasted_where::<CommentUpdated>(|event| {
        event.channels == [format!("presence-boards.{}.0", board.id)]
            && event.payload["comment"]["resolved_by"]["name"] == teammate.name.as_str()
    });

    app.delete(&url).acting_as(&owner).await.assert_redirect();

    let reopened = Comment::find_or_fail(thread.id).await?;
    assert!(reopened.resolved_at.is_none());
    assert_eq!(reopened.resolved_by_id, None);

    Ok(())
}

#[laravel::test]
async fn viewers_cannot_reply_or_resolve(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let viewer = member_of(&board, Role::Viewer).await?;
    let thread = create!(Comment {
        board: &board,
        user: &owner,
        body: "Thread"
    })
    .await?;

    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&viewer)
        .json(json!({ "parent_id": thread.id, "body": "me too" }))
        .await
        .assert_forbidden();

    app.post(format!("/boards/{}/comments/{}/resolution", board.id, thread.id))
        .acting_as(&viewer)
        .await
        .assert_forbidden();

    Ok(())
}

#[laravel::test]
async fn replies_and_strangers_cannot_be_resolved(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let board = board_for(&owner).await?;

    let thread = create!(Comment {
        board: &board,
        user: &owner,
        body: "Thread"
    })
    .await?;
    let reply = create!(Comment {
        board: &board,
        user: &owner,
        parent_id: thread.id,
        body: "Reply"
    })
    .await?;

    app.post(format!("/boards/{}/comments/{}/resolution", board.id, reply.id))
        .acting_as(&owner)
        .await
        .assert_not_found();

    app.post(format!("/boards/{}/comments/{}/resolution", board.id, thread.id))
        .acting_as(&stranger)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn deleting_a_thread_deletes_its_replies(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;

    let thread = create!(Comment {
        board: &board,
        user: &owner,
        body: "Thread"
    })
    .await?;
    let reply = create!(Comment {
        board: &board,
        user: &owner,
        parent_id: thread.id,
        body: "Reply"
    })
    .await?;

    app.delete(format!("/boards/{}/comments/{}", board.id, thread.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    app.assert_database_missing("comments", json!({ "id": reply.id })).await;

    Ok(())
}

#[laravel::test]
async fn mentions_match_whole_names_from_the_comment_text(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let ann = create!(User {
        name: "Ann",
        email: "ann@example.com",
        password: "password"
    })
    .await?;
    let anna = create!(User {
        name: "Anna",
        email: "anna@example.com",
        password: "password"
    })
    .await?;
    let board = board_for(&owner).await?;
    board.add_member(&ann, Role::Commenter).await?;
    board.add_member(&anna, Role::Commenter).await?;

    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&owner)
        .json(json!({ "body": "@Anna can you look? Not you @Annabel", "mentions": [ann.id] }))
        .await
        .assert_redirect();

    let recipients: Vec<u64> = Notification::query().get().await?.iter().map(|n| n.user_id).collect();
    assert_eq!(recipients, [anna.id]);

    Ok(())
}
