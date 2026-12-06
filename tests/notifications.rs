mod support;

use app::events::NotificationCreated;
use app::models::{Comment, Notification, NotificationKind, Role, User};
use laravel::broadcast;
use laravel::model::create;
use laravel::testing::prelude::*;

use support::board_for;

async fn notify(recipient: &User, actor: &User) -> laravel::Result<Notification> {
    let board = board_for(actor).await?;
    board.add_member(recipient, Role::Commenter).await?;
    let comment = create!(Comment {
        board: &board,
        user: actor,
        body: "Ping"
    })
    .await?;

    create!(Notification {
        user_id: recipient.id,
        actor_id: actor.id,
        board_id: board.id,
        comment_id: comment.id,
        kind: NotificationKind::Mention,
    })
    .await
}

#[laravel::test]
async fn new_notifications_are_broadcast_to_their_recipient(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let teammate = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board.add_member(&teammate, Role::Commenter).await?;
    let broadcasts = broadcast::fake();

    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&owner)
        .json(json!({ "body": format!("hey @{}", teammate.name) }))
        .await
        .assert_redirect();

    broadcasts.assert_broadcasted_where::<NotificationCreated>(|event| {
        event.channels == [format!("private-users.{}", teammate.id)]
    });

    Ok(())
}

#[laravel::test]
async fn pages_share_recent_notifications_and_the_unread_count(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let teammate = User::factory().create().await?;
    notify(&teammate, &owner).await?;

    app.get("/boards")
        .acting_as(&teammate)
        .await
        .assert_inertia()
        .equals("notifications.unread", 1)
        .equals("notifications.items.0.kind", "mention")
        .equals("notifications.items.0.actor_name", owner.name.as_str())
        .equals("notifications.items.0.board_name", "Platform")
        .equals("notifications.items.0.excerpt", "Ping");

    app.get("/boards")
        .acting_as(&owner)
        .await
        .assert_inertia()
        .equals("notifications.unread", 0);

    Ok(())
}

#[laravel::test]
async fn notifications_disappear_when_the_recipient_leaves_the_board(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let teammate = User::factory().create().await?;
    let notification = notify(&teammate, &owner).await?;

    app::models::Board::find_or_fail(notification.board_id)
        .await?
        .members()
        .detach(&teammate)
        .await?;

    app.get("/boards")
        .acting_as(&teammate)
        .await
        .assert_inertia()
        .equals("notifications.unread", 0)
        .has_count("notifications.items", 0);

    Ok(())
}

#[laravel::test]
async fn opening_a_notification_marks_it_read_and_goes_to_the_comment(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let teammate = User::factory().create().await?;
    let notification = notify(&teammate, &owner).await?;

    app.patch(format!("/notifications/{}", notification.id))
        .acting_as(&owner)
        .await
        .assert_not_found();

    app.patch(format!("/notifications/{}", notification.id))
        .acting_as(&teammate)
        .await
        .assert_redirect_to(format!(
            "/boards/{}?comment={}",
            notification.board_id, notification.comment_id
        ));

    assert!(Notification::find_or_fail(notification.id).await?.read_at.is_some());

    Ok(())
}

#[laravel::test]
async fn users_can_mark_all_their_notifications_read(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let teammate = User::factory().create().await?;
    notify(&teammate, &owner).await?;
    notify(&teammate, &owner).await?;
    let theirs = notify(&owner, &teammate).await?;

    app.post("/notifications/read")
        .acting_as(&teammate)
        .await
        .assert_redirect();

    let unread = Notification::query()
        .filter(Notification::read_at.is_null())
        .get()
        .await?;

    assert_eq!(unread.len(), 1);
    assert_eq!(unread[0].id, theirs.id);

    Ok(())
}
