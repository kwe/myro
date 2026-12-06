mod support;

use app::models::{Board, Snapshot, User};
use laravel::model::create;
use laravel::testing::prelude::*;

use support::{board_for, sticky};

async fn snapshot_of(board: &Board, user: &User, name: &str) -> laravel::Result<Snapshot> {
    create!(Snapshot {
        board: board,
        user: user,
        name: name,
        elements: board.elements.clone(),
    })
    .await
}

#[laravel::test]
async fn members_save_named_snapshots_of_the_board_they_see(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let visible = json!({ "s": sticky("s", "not saved to the board yet") });

    app.post(format!("/boards/{}/snapshots", board.id))
        .acting_as(&user)
        .json(json!({ "name": "Before the refactor", "elements": visible }))
        .await
        .assert_ok()
        .assert_json_path("snapshot.name", "Before the refactor")
        .assert_json_path("snapshot.user.name", user.name.as_str());

    let snapshot = Snapshot::query()
        .filter(Snapshot::board_id.eq(board.id))
        .first()
        .await?
        .expect("snapshot was saved");

    assert_eq!(snapshot.user_id, user.id);
    assert_eq!(snapshot.elements, visible);

    Ok(())
}

#[laravel::test]
async fn snapshots_reject_malformed_elements(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    app.post(format!("/boards/{}/snapshots", board.id))
        .acting_as(&user)
        .json(json!({ "name": "Broken", "elements": { "x": { "id": "x", "type": "blob" } } }))
        .await
        .assert_invalid(&["elements.x"]);

    app.assert_database_missing("snapshots", json!({ "board_id": board.id }))
        .await;

    Ok(())
}

#[laravel::test]
async fn snapshots_need_a_name(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    app.post(format!("/boards/{}/snapshots", board.id))
        .acting_as(&user)
        .json(json!({ "name": "" }))
        .await
        .assert_invalid(&["name"]);

    Ok(())
}

#[laravel::test]
async fn a_snapshot_keeps_its_elements_after_the_board_changes(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let snapshot = snapshot_of(&board, &user, "v1").await?;

    app.patch(format!("/boards/{}/elements", board.id))
        .acting_as(&user)
        .json(json!({ "upserts": { "n": sticky("n", "new") }, "deletes": ["a"] }))
        .await
        .assert_no_content();

    app.get(format!("/boards/{}/snapshots/{}", board.id, snapshot.id))
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_json_path("elements.a.text", "API")
        .assert_json_missing_path("elements.n");

    Ok(())
}

#[laravel::test]
async fn the_history_lists_newest_snapshots_first_without_their_elements(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    snapshot_of(&board, &user, "first").await?;
    snapshot_of(&board, &user, "second").await?;

    app.get(format!("/boards/{}/snapshots", board.id))
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_json_path("snapshots.0.name", "second")
        .assert_json_path("snapshots.1.name", "first")
        .assert_json_missing_path("snapshots.0.elements");

    Ok(())
}

#[laravel::test]
async fn older_snapshots_load_a_page_at_a_time(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    for n in 1..=31 {
        snapshot_of(&board, &user, &format!("v{n}")).await?;
    }

    let first = app
        .get(format!("/boards/{}/snapshots", board.id))
        .acting_as(&user)
        .await;
    first
        .assert_ok()
        .assert_json_count_at("snapshots", 30)
        .assert_json_path("snapshots.0.name", "v31")
        .assert_json_path("has_more", true);

    let oldest_seen = first.json()["snapshots"][29]["id"].as_u64().unwrap();

    app.get(format!("/boards/{}/snapshots?before={oldest_seen}", board.id))
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_json_count_at("snapshots", 1)
        .assert_json_path("snapshots.0.name", "v1")
        .assert_json_path("has_more", false);

    Ok(())
}

#[laravel::test]
async fn non_members_cannot_see_or_save_snapshots(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let snapshot = snapshot_of(&board, &owner, "v1").await?;

    app.get(format!("/boards/{}/snapshots", board.id))
        .acting_as(&stranger)
        .await
        .assert_not_found();
    app.get(format!("/boards/{}/snapshots/{}", board.id, snapshot.id))
        .acting_as(&stranger)
        .await
        .assert_not_found();
    app.post(format!("/boards/{}/snapshots", board.id))
        .acting_as(&stranger)
        .json(json!({ "name": "mine now" }))
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn snapshots_are_only_reachable_through_their_own_board(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let other = board_for(&user).await?;
    let snapshot = snapshot_of(&other, &user, "elsewhere").await?;

    app.get(format!("/boards/{}/snapshots/{}", board.id, snapshot.id))
        .acting_as(&user)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn authors_and_the_owner_can_delete_snapshots_but_others_cannot(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let author = User::factory().create().await?;
    let other = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board.members().attach([&author, &other]).await?;
    let first = snapshot_of(&board, &author, "first").await?;
    let second = snapshot_of(&board, &author, "second").await?;

    let url = |snapshot: &Snapshot| format!("/boards/{}/snapshots/{}", board.id, snapshot.id);

    app.delete(url(&first)).acting_as(&other).await.assert_forbidden();
    app.delete(url(&first)).acting_as(&author).await.assert_no_content();
    app.delete(url(&second)).acting_as(&owner).await.assert_no_content();

    app.assert_database_missing("snapshots", json!({ "board_id": board.id }))
        .await;

    Ok(())
}

#[laravel::test]
async fn a_board_keeps_at_most_200_snapshots(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    for n in 0..200 {
        snapshot_of(&board, &user, &format!("v{n}")).await?;
    }

    app.post(format!("/boards/{}/snapshots", board.id))
        .acting_as(&user)
        .json(json!({ "name": "one too many" }))
        .await
        .assert_invalid(&["name"]);

    Ok(())
}
