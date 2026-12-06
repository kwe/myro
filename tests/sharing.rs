mod support;

use app::events::MembershipChanged;
use app::models::{Board, Role, User};
use laravel::broadcast;
use laravel::testing::prelude::*;

use support::{board_for, member_of, sticky};

#[laravel::test]
async fn viewers_can_look_but_not_edit_or_comment(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let viewer = member_of(&board, Role::Viewer).await?;

    app.get(format!("/boards/{}", board.id))
        .acting_as(&viewer)
        .await
        .assert_inertia()
        .equals("role", "viewer")
        .equals("is_owner", false)
        .equals("sharing", json!(null));
    app.get(format!("/boards/{}/elements", board.id))
        .acting_as(&viewer)
        .await
        .assert_ok();

    app.patch(format!("/boards/{}/elements", board.id))
        .acting_as(&viewer)
        .json(json!({ "upserts": { "n": sticky("n", "sneaky") } }))
        .await
        .assert_forbidden();
    app.patch(format!("/boards/{}", board.id))
        .acting_as(&viewer)
        .json(json!({ "name": "Renamed" }))
        .await
        .assert_forbidden();
    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&viewer)
        .json(json!({ "body": "Nice" }))
        .await
        .assert_forbidden();

    let board = Board::find_or_fail(board.id).await?;
    assert!(board.elements.get("n").is_none());
    assert_eq!(board.name, "Platform");

    Ok(())
}

#[laravel::test]
async fn commenters_can_comment_but_not_edit(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let commenter = member_of(&board, Role::Commenter).await?;

    app.post(format!("/boards/{}/comments", board.id))
        .acting_as(&commenter)
        .json(json!({ "element_id": "a", "body": "Is this cached?" }))
        .await
        .assert_redirect();
    app.patch(format!("/boards/{}/elements", board.id))
        .acting_as(&commenter)
        .json(json!({ "deletes": ["a"] }))
        .await
        .assert_forbidden();

    app.assert_database_has(
        "comments",
        json!({ "user_id": commenter.id, "body": "Is this cached?" }),
    )
    .await;

    Ok(())
}

#[laravel::test]
async fn editors_can_edit(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let editor = member_of(&board, Role::Editor).await?;

    app.patch(format!("/boards/{}/elements", board.id))
        .acting_as(&editor)
        .json(json!({ "deletes": ["b"] }))
        .await
        .assert_no_content();
    app.delete(format!("/boards/{}", board.id))
        .acting_as(&editor)
        .await
        .assert_forbidden();

    Ok(())
}

#[laravel::test]
async fn invite_links_grant_the_role_the_owner_picked(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let guest = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let broadcasts = broadcast::fake();

    app.patch(format!("/boards/{}/invite", board.id))
        .acting_as(&owner)
        .json(json!({ "invite_role": "commenter" }))
        .await
        .assert_redirect();

    app.get(format!("/invites/{}", board.share_token))
        .acting_as(&guest)
        .await
        .assert_redirect_to(format!("/boards/{}", board.id));

    assert_eq!(board.role_of(&guest).await?, Some(Role::Commenter));
    broadcasts.assert_broadcasted_where::<MembershipChanged>(|event| {
        event.channels == [format!("presence-boards.{}.0", board.id)]
            && event.payload["user_id"] == guest.id
            && event.payload["role"] == "commenter"
    });

    Ok(())
}

#[laravel::test]
async fn only_the_owner_sees_and_changes_sharing(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let editor = member_of(&board, Role::Editor).await?;
    let viewer = member_of(&board, Role::Viewer).await?;

    app.get(format!("/boards/{}", board.id))
        .acting_as(&editor)
        .await
        .assert_inertia()
        .equals("sharing", json!(null));

    app.patch(format!("/boards/{}/invite", board.id))
        .acting_as(&editor)
        .json(json!({ "invite_role": "editor" }))
        .await
        .assert_forbidden();
    app.patch(format!("/boards/{}/members/{}", board.id, viewer.id))
        .acting_as(&editor)
        .json(json!({ "role": "editor" }))
        .await
        .assert_forbidden();
    app.delete(format!("/boards/{}/members/{}", board.id, viewer.id))
        .acting_as(&editor)
        .await
        .assert_forbidden();
    app.post(format!("/boards/{}/public-link", board.id))
        .acting_as(&editor)
        .await
        .assert_forbidden();

    assert_eq!(board.role_of(&viewer).await?, Some(Role::Viewer));
    assert!(Board::find_or_fail(board.id).await?.public_token.is_none());

    Ok(())
}

#[laravel::test]
async fn the_owner_changes_roles_and_removes_members(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let member = member_of(&board, Role::Viewer).await?;
    let broadcasts = broadcast::fake();

    app.get(format!("/boards/{}", board.id))
        .acting_as(&owner)
        .await
        .assert_inertia()
        .equals("members.1.name", member.name.as_str())
        .equals("members.1.role", "viewer");

    app.patch(format!("/boards/{}/members/{}", board.id, member.id))
        .acting_as(&owner)
        .json(json!({ "role": "editor" }))
        .await
        .assert_redirect();
    assert_eq!(board.role_of(&member).await?, Some(Role::Editor));

    app.patch(format!("/boards/{}/members/{}", board.id, member.id))
        .acting_as(&owner)
        .json(json!({ "role": "owner" }))
        .await
        .assert_invalid(&["role"]);

    app.delete(format!("/boards/{}/members/{}", board.id, member.id))
        .acting_as(&owner)
        .await
        .assert_redirect();
    assert!(!board.has_member(&member).await?);

    app.get(format!("/boards/{}", board.id))
        .acting_as(&member)
        .await
        .assert_not_found();

    broadcasts.assert_broadcasted_where::<MembershipChanged>(|event| {
        event.payload["user_id"] == member.id && event.payload["role"].is_null()
    });

    Ok(())
}

#[laravel::test]
async fn the_owner_cannot_be_demoted_or_removed(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;

    app.patch(format!("/boards/{}/members/{}", board.id, owner.id))
        .acting_as(&owner)
        .json(json!({ "role": "viewer" }))
        .await
        .assert_forbidden();
    app.delete(format!("/boards/{}/members/{}", board.id, owner.id))
        .acting_as(&owner)
        .await
        .assert_forbidden();

    assert_eq!(board.role_of(&owner).await?, Some(Role::Editor));

    Ok(())
}

#[laravel::test]
async fn members_can_leave_a_board(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let member = member_of(&board, Role::Commenter).await?;

    app.delete(format!("/boards/{}/members/{}", board.id, member.id))
        .acting_as(&member)
        .await
        .assert_redirect_to("/boards");

    assert!(!board.has_member(&member).await?);

    Ok(())
}

#[laravel::test]
async fn public_links_show_a_read_only_copy_to_anyone(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;

    app.post(format!("/boards/{}/public-link", board.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    let token = Board::find_or_fail(board.id)
        .await?
        .public_token
        .expect("public link is on");

    app.get(format!("/public/{token}"))
        .await
        .assert_inertia()
        .component("Boards/Public")
        .equals("board.name", "Platform")
        .equals("board.elements.a.text", "API")
        .equals("board.owner", owner.name.as_str())
        .missing("board.id")
        .missing("comments");

    app.get(format!("/boards/{}", board.id))
        .acting_as(&owner)
        .await
        .assert_inertia()
        .satisfies("sharing.public_url", |url: String| {
            url.ends_with(&format!("/public/{token}"))
        });

    app.delete(format!("/boards/{}/public-link", board.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    app.get(format!("/public/{token}")).await.assert_not_found();

    Ok(())
}

#[laravel::test]
async fn regenerating_a_public_link_retires_the_old_one(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let url = format!("/boards/{}/public-link", board.id);

    app.post(&url).acting_as(&owner).await.assert_redirect();
    let first = Board::find_or_fail(board.id)
        .await?
        .public_token
        .expect("public link is on");

    app.post(&url).acting_as(&owner).await.assert_redirect();
    let second = Board::find_or_fail(board.id)
        .await?
        .public_token
        .expect("public link is on");

    assert_ne!(first, second);
    app.get(format!("/public/{first}")).await.assert_not_found();
    app.get(format!("/public/{second}")).await.assert_ok();

    Ok(())
}

/// Channel authorization needs a real broadcaster to sign with, even though the broadcasts themselves are faked...
fn app_with_reverb() -> Application {
    app::testing::configure()
        .with_envs([
            ("BROADCAST_CONNECTION", "reverb"),
            ("REVERB_APP_ID", "myro"),
            ("REVERB_APP_KEY", "myro-key"),
            ("REVERB_APP_SECRET", "secret"),
        ])
        .create()
}

#[laravel::test(app = app_with_reverb)]
async fn removing_a_member_moves_the_board_to_a_new_realtime_channel(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let member = member_of(&board, Role::Editor).await?;
    let broadcasts = broadcast::fake();
    let old_channel = format!("presence-boards.{}.0", board.id);

    let subscribe = |user: &User, channel: &str| {
        app.post("/broadcasting/auth")
            .acting_as(user)
            .form([("socket_id", "1234.5678"), ("channel_name", channel)])
    };

    subscribe(&member, &old_channel).await.assert_ok();

    app.delete(format!("/boards/{}/members/{}", board.id, member.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    broadcasts.assert_broadcasted_where::<MembershipChanged>(|event| {
        event.channels == [old_channel.clone()] && event.payload["role"].is_null()
    });

    let new_channel = format!("presence-boards.{}.1", board.id);
    subscribe(&member, &new_channel).await.assert_forbidden();
    subscribe(&owner, &new_channel).await.assert_ok();
    subscribe(&owner, &old_channel).await.assert_forbidden();

    app.get(format!("/boards/{}", board.id))
        .acting_as(&owner)
        .await
        .assert_inertia()
        .equals("channel", format!("boards.{}.1", board.id).as_str());

    Ok(())
}

#[laravel::test]
async fn a_removed_member_cannot_rejoin_with_the_old_invite_link(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let member = member_of(&board, Role::Editor).await?;

    app.delete(format!("/boards/{}/members/{}", board.id, member.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    app.get(format!("/invites/{}", board.share_token))
        .acting_as(&member)
        .await
        .assert_not_found();
    assert!(!board.has_member(&member).await?);

    Ok(())
}

#[laravel::test]
async fn a_demoted_member_cannot_leave_and_rejoin_as_an_editor(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let member = member_of(&board, Role::Editor).await?;

    app.patch(format!("/boards/{}/members/{}", board.id, member.id))
        .acting_as(&owner)
        .json(json!({ "role": "viewer" }))
        .await
        .assert_redirect();
    app.delete(format!("/boards/{}/members/{}", board.id, member.id))
        .acting_as(&member)
        .await
        .assert_redirect_to("/boards");

    app.get(format!("/invites/{}", board.share_token))
        .acting_as(&member)
        .await
        .assert_not_found();
    assert_eq!(board.role_of(&member).await?, None);

    Ok(())
}

#[laravel::test]
async fn the_owner_can_reset_the_invite_link(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let guest = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let editor = member_of(&board, Role::Editor).await?;

    app.post(format!("/boards/{}/invite", board.id))
        .acting_as(&editor)
        .await
        .assert_forbidden();
    app.post(format!("/boards/{}/invite", board.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    app.get(format!("/invites/{}", board.share_token))
        .acting_as(&guest)
        .await
        .assert_not_found();

    let token = Board::find_or_fail(board.id).await?.share_token;
    app.get(format!("/invites/{token}"))
        .acting_as(&guest)
        .await
        .assert_redirect_to(format!("/boards/{}", board.id));

    Ok(())
}

#[laravel::test]
async fn public_viewers_can_check_for_changes_cheaply(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let board = board_for(&owner).await?;

    app.get("/public/not-a-token/version").await.assert_not_found();

    app.post(format!("/boards/{}/public-link", board.id))
        .acting_as(&owner)
        .await
        .assert_redirect();
    let token = Board::find_or_fail(board.id)
        .await?
        .public_token
        .expect("public link is on");

    app.get(format!("/public/{token}/version"))
        .await
        .assert_ok()
        .assert_json_matches(|json| json.has("updated_at"));

    Ok(())
}
