mod support;

use app::models::{Board, Folder, Membership, Role, User};
use laravel::model::{create, joined};
use laravel::testing::prelude::*;
use serde_json::Value;

use support::{board_for, sticky};

#[laravel::test]
async fn search_matches_board_names_tags_and_element_text(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    board_for(&user).await?;
    board_named(&user, "Checkout flow", json!({ "n": sticky("n", "Payments service") })).await?;
    let roadmap = board_named(&user, "Roadmap", json!({ "c": labelled_connector("Uses SQL") })).await?;
    app.put(format!("/boards/{}/tags", roadmap.id))
        .acting_as(&user)
        .json(json!({ "tags": ["Q3 Planning"] }))
        .await
        .assert_redirect();
    let other = User::factory().create().await?;
    board_named(&other, "Checkout v2", json!({})).await?;

    for (q, expected) in [
        ("checkout", vec!["Checkout flow"]),
        ("DB", vec!["Platform"]),
        ("payments", vec!["Checkout flow"]),
        ("sql", vec!["Roadmap"]),
        ("planning", vec!["Roadmap"]),
        ("_", vec![]),
    ] {
        app.get(format!("/boards?q={q}"))
            .acting_as(&user)
            .await
            .assert_inertia()
            .component("Boards/Index")
            .equals("filters.q", q)
            .satisfies("boards", |boards: Vec<Value>| {
                boards
                    .iter()
                    .map(|board| board["name"].as_str().unwrap())
                    .eq(expected.iter().copied())
            });
    }

    app.get("/boards?q=payments")
        .acting_as(&user)
        .await
        .assert_inertia()
        .equals("boards.0.element_count", 1)
        .equals("boards.0.matches", json!(["Payments service"]))
        .missing("boards.0.elements");

    Ok(())
}

#[laravel::test]
async fn members_can_favorite_a_board_just_for_themselves(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let member = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board.members().attach(&member).await?;
    board_named(&owner, "Scratch", json!({})).await?;

    app.post(format!("/boards/{}/favorite", board.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    app.get("/boards?favorites=1")
        .acting_as(&owner)
        .await
        .assert_inertia()
        .has_count("boards", 1)
        .equals("boards.0.name", "Platform")
        .has("boards.0.join.favorited_at");
    app.get("/boards?favorites=1")
        .acting_as(&member)
        .await
        .assert_inertia()
        .has_count("boards", 0);

    app.delete(format!("/boards/{}/favorite", board.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    app.get("/boards?favorites=1")
        .acting_as(&owner)
        .await
        .assert_inertia()
        .has_count("boards", 0);

    Ok(())
}

#[laravel::test]
async fn non_members_cannot_organize_a_board(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let board = board_for(&owner).await?;

    app.post(format!("/boards/{}/favorite", board.id))
        .acting_as(&stranger)
        .await
        .assert_not_found();
    app.put(format!("/boards/{}/tags", board.id))
        .acting_as(&stranger)
        .json(json!({ "tags": ["spam"] }))
        .await
        .assert_not_found();
    app.put(format!("/boards/{}/folder", board.id))
        .acting_as(&stranger)
        .json(json!({ "folder_id": null }))
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn viewers_organize_their_dashboard_but_cannot_retag_a_board(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let viewer = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board
        .members()
        .attach((&viewer, joined!(Membership { role: Role::Viewer })))
        .await?;

    app.put(format!("/boards/{}/tags", board.id))
        .acting_as(&viewer)
        .json(json!({ "tags": [] }))
        .await
        .assert_forbidden();
    app.post(format!("/boards/{}/favorite", board.id))
        .acting_as(&viewer)
        .await
        .assert_redirect();

    app.get("/boards?favorites=1")
        .acting_as(&viewer)
        .await
        .assert_inertia()
        .has_count("boards", 1)
        .equals("boards.0.join.role", "viewer");

    Ok(())
}

#[laravel::test]
async fn boards_can_be_filed_into_your_own_folders(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    board_named(&user, "Loose", json!({})).await?;

    app.post("/folders")
        .acting_as(&user)
        .json(json!({ "name": "Architecture" }))
        .await
        .assert_redirect();
    let folder = user.folders().first().await?.expect("folder was created");

    app.put(format!("/boards/{}/folder", board.id))
        .acting_as(&user)
        .json(json!({ "folder_id": folder.id }))
        .await
        .assert_redirect();

    app.get(format!("/boards?folder={}", folder.id))
        .acting_as(&user)
        .await
        .assert_inertia()
        .has_count("boards", 1)
        .equals("boards.0.name", "Platform")
        .equals("folders.0.name", "Architecture")
        .equals("folders.0.boards_count", 1);

    app.put(format!("/boards/{}/folder", board.id))
        .acting_as(&user)
        .json(json!({ "folder_id": null }))
        .await
        .assert_redirect();

    app.get(format!("/boards?folder={}", folder.id))
        .acting_as(&user)
        .await
        .assert_inertia()
        .has_count("boards", 0);

    Ok(())
}

#[laravel::test]
async fn folders_are_private_to_their_owner(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let other = User::factory().create().await?;
    let board = board_for(&user).await?;
    let theirs = create!(Folder {
        user: &other,
        name: "Theirs"
    })
    .await?;

    app.put(format!("/boards/{}/folder", board.id))
        .acting_as(&user)
        .json(json!({ "folder_id": theirs.id }))
        .await
        .assert_invalid(&["folder_id"]);
    app.patch(format!("/folders/{}", theirs.id))
        .acting_as(&user)
        .json(json!({ "name": "Mine now" }))
        .await
        .assert_not_found();
    app.delete(format!("/folders/{}", theirs.id))
        .acting_as(&user)
        .await
        .assert_not_found();

    app.post("/folders")
        .acting_as(&user)
        .json(json!({ "name": "Theirs" }))
        .await
        .assert_redirect();

    Ok(())
}

#[laravel::test]
async fn folder_names_are_unique_per_user(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let folder = create!(Folder {
        user: &user,
        name: "Ideas"
    })
    .await?;

    app.post("/folders")
        .acting_as(&user)
        .json(json!({ "name": "Ideas" }))
        .await
        .assert_invalid(&["name"]);
    app.patch(format!("/folders/{}", folder.id))
        .acting_as(&user)
        .json(json!({ "name": "Ideas" }))
        .await
        .assert_redirect();
    app.patch(format!("/folders/{}", folder.id))
        .acting_as(&user)
        .json(json!({ "name": "Backlog" }))
        .await
        .assert_redirect();

    app.assert_database_has("folders", json!({ "id": folder.id, "name": "Backlog" }))
        .await;

    Ok(())
}

#[laravel::test]
async fn deleting_a_folder_keeps_its_boards(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let folder = create!(Folder {
        user: &user,
        name: "Old"
    })
    .await?;
    app.put(format!("/boards/{}/folder", board.id))
        .acting_as(&user)
        .json(json!({ "folder_id": folder.id }))
        .await
        .assert_redirect();

    app.delete(format!("/folders/{}", folder.id))
        .acting_as(&user)
        .await
        .assert_redirect_to("/boards");

    app.assert_database_missing("folders", json!({ "id": folder.id })).await;
    app.assert_database_has(
        "board_user",
        json!({ "board_id": board.id, "user_id": user.id, "folder_id": null }),
    )
    .await;

    Ok(())
}

#[laravel::test]
async fn tags_are_normalized_shared_and_filterable(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let member = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board.members().attach(&member).await?;
    board_named(&owner, "Untagged", json!({})).await?;

    app.put(format!("/boards/{}/tags", board.id))
        .acting_as(&member)
        .json(json!({ "tags": ["Backend", " backend ", "infra"] }))
        .await
        .assert_redirect();

    let board = Board::find_or_fail(board.id).await?;
    assert_eq!(board.tags.0, vec!["backend", "infra"]);

    app.get("/boards?tag=infra")
        .acting_as(&owner)
        .await
        .assert_inertia()
        .has_count("boards", 1)
        .equals("boards.0.name", "Platform")
        .equals("tags", json!(["backend", "infra"]));

    let too_long = "x".repeat(31);
    app.put(format!("/boards/{}/tags", board.id))
        .acting_as(&owner)
        .json(json!({ "tags": [too_long] }))
        .await
        .assert_invalid(&["tags.0"]);

    Ok(())
}

async fn board_named(user: &User, name: &str, elements: Value) -> laravel::Result<Board> {
    let board = create!(Board {
        user: user,
        name,
        elements,
        share_token: laravel::str::random(40),
    })
    .await?;
    board.members().attach(user).await?;

    Ok(board)
}

fn labelled_connector(label: &str) -> Value {
    json!({
        "id": "c", "type": "connector", "from": "a", "to": "b", "label": label, "stroke": "#000",
        "dashed": false, "arrow": "end", "routing": "straight", "z": 1
    })
}
