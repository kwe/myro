mod support;

use app::models::{Board, User};
use laravel::testing::prelude::*;
use serde_json::Value;

use support::{board_for, sticky};

#[laravel::test]
async fn guests_are_sent_to_login(app: Application) {
    app.get("/boards").await.assert_redirect_to("/login");
}

#[laravel::test]
async fn members_see_their_boards(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    board_for(&user).await?;

    app.get("/boards")
        .acting_as(&user)
        .await
        .assert_inertia()
        .component("Boards/Index")
        .equals("boards.0.name", "Platform");

    Ok(())
}

#[laravel::test]
async fn creating_a_board_from_a_template_stores_its_elements(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/boards")
        .acting_as(&user)
        .json(json!({
            "name": "Checkout",
            "elements": { "x1": sticky("x1", "hello") }
        }))
        .await
        .assert_redirect();

    let board = Board::query()
        .filter(Board::name.eq("Checkout"))
        .first()
        .await?
        .expect("board was created");

    assert_eq!(board.user_id, user.id);
    assert_eq!(board.elements["x1"]["text"], "hello");
    assert!(board.has_member(&user).await?);

    Ok(())
}

#[laravel::test]
async fn a_board_needs_a_name(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/boards")
        .acting_as(&user)
        .json(json!({ "name": "" }))
        .await
        .assert_invalid(&["name"]);

    Ok(())
}

#[laravel::test]
async fn members_can_open_a_board(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    app.get(format!("/boards/{}", board.id))
        .acting_as(&user)
        .await
        .assert_inertia()
        .component("Boards/Show")
        .equals("board.elements.a.text", "API")
        .equals("is_owner", true)
        .equals("role", "editor")
        .has("sharing.invite_url")
        .missing("board.share_token")
        .missing("board.public_token");

    Ok(())
}

#[laravel::test]
async fn non_members_cannot_see_a_board(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let board = board_for(&owner).await?;

    app.get(format!("/boards/{}", board.id))
        .acting_as(&stranger)
        .await
        .assert_not_found();

    app.patch(format!("/boards/{}/elements", board.id))
        .acting_as(&stranger)
        .json(json!({ "deletes": ["a"] }))
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn element_changes_merge_without_touching_other_elements(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    app.patch(format!("/boards/{}/elements", board.id))
        .acting_as(&user)
        .json(json!({
            "upserts": { "c": {
                "id": "c", "type": "connector", "from": "a", "to": "b", "label": "SQL",
                "stroke": "#000", "dashed": false, "arrow": "end", "routing": "straight", "z": 3
            } },
            "deletes": []
        }))
        .await
        .assert_no_content();

    app.patch(format!("/boards/{}/elements", board.id))
        .acting_as(&user)
        .json(json!({ "deletes": ["b"] }))
        .await
        .assert_no_content();

    let board = Board::find_or_fail(board.id).await?;

    assert_eq!(board.elements["a"]["text"], "API");
    assert_eq!(board.elements["c"]["label"], "SQL");
    assert!(board.elements.get("b").is_none());

    Ok(())
}

#[laravel::test]
async fn malformed_elements_are_rejected(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let url = format!("/boards/{}/elements", board.id);

    app.patch(&url)
        .acting_as(&user)
        .json(json!({ "upserts": { "bad": null } }))
        .await
        .assert_invalid(&["upserts.bad"]);
    app.patch(&url)
        .acting_as(&user)
        .json(json!({ "upserts": { "x": sticky("y", "hi") } }))
        .await
        .assert_invalid(&["upserts.x"]);
    app.post("/boards")
        .acting_as(&user)
        .json(json!({ "name": "Broken", "elements": { "a": { "type": "shape" } } }))
        .await
        .assert_invalid(&["elements.a"]);

    for (w, h) in [(0, 150), (170, -5)] {
        let mut shape = sticky("s", "flat");
        shape["w"] = json!(w);
        shape["h"] = json!(h);

        app.patch(&url)
            .acting_as(&user)
            .json(json!({ "upserts": { "s": shape } }))
            .await
            .assert_invalid(&["upserts.s"]);
        app.post("/boards")
            .acting_as(&user)
            .json(json!({ "name": "Flat", "elements": { "s": shape } }))
            .await
            .assert_invalid(&["elements.s"]);
    }

    let too_many: Vec<String> = (0..501).map(|i| format!("e{i}")).collect();
    app.patch(&url)
        .acting_as(&user)
        .json(json!({ "deletes": too_many }))
        .await
        .assert_invalid(&["deletes"]);

    let board = Board::find_or_fail(board.id).await?;
    assert!(board.elements.get("bad").is_none());
    assert!(board.elements.get("s").is_none());

    Ok(())
}

#[laravel::test]
async fn members_can_fetch_the_latest_elements(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let board = board_for(&owner).await?;

    app.get(format!("/boards/{}/elements", board.id))
        .acting_as(&owner)
        .await
        .assert_ok()
        .assert_json_path("elements.a.text", "API");

    app.get(format!("/boards/{}/elements", board.id))
        .acting_as(&stranger)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn invite_links_add_the_visitor_as_a_member(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let guest = User::factory().create().await?;
    let board = board_for(&owner).await?;

    app.get(format!("/invites/{}", board.share_token))
        .acting_as(&guest)
        .await
        .assert_redirect_to(format!("/boards/{}", board.id));

    assert!(board.has_member(&guest).await?);

    app.get("/invites/not-a-real-token")
        .acting_as(&guest)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn only_the_owner_can_delete_a_board(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let member = User::factory().create().await?;
    let board = board_for(&owner).await?;
    board.members().attach(&member).await?;

    app.delete(format!("/boards/{}", board.id))
        .acting_as(&member)
        .await
        .assert_forbidden();
    app.delete(format!("/boards/{}", board.id))
        .acting_as(&owner)
        .await
        .assert_redirect();

    app.assert_database_missing("boards", json!({ "id": board.id })).await;

    Ok(())
}

#[laravel::test]
async fn blank_labels_and_text_are_kept_as_empty_strings(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let connector = json!({
        "id": "c", "type": "connector", "from": "a", "to": "b", "label": "", "stroke": "#4b5563",
        "dashed": false, "arrow": "end", "routing": "straight", "z": 2
    });

    app.patch(format!("/boards/{}/elements", board.id))
        .acting_as(&user)
        .json(json!({ "upserts": { "c": connector, "n": sticky("n", "") } }))
        .await
        .assert_no_content();

    let board = Board::find_or_fail(board.id).await?;
    assert_eq!(board.elements["c"]["label"], "");
    assert_eq!(board.elements["n"]["text"], "");

    Ok(())
}

fn icon(id: &str, key: Option<&str>) -> Value {
    json!({
        "id": id, "type": "shape", "kind": "icon", "x": 0, "y": 0, "w": 64, "h": 64,
        "text": "Lambda", "fill": "#ea580c", "stroke": "#ea580c", "fontSize": 13, "z": 1, "icon": key
    })
}

#[laravel::test]
async fn library_icons_can_be_added_to_a_board(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    app.patch(format!("/boards/{}/elements", board.id))
        .acting_as(&user)
        .json(json!({ "upserts": { "fn": icon("fn", Some("aws:lambda")) } }))
        .await
        .assert_no_content();

    let board = Board::find_or_fail(board.id).await?;
    assert_eq!(board.elements["fn"]["icon"], "aws:lambda");

    Ok(())
}

#[laravel::test]
async fn icon_shapes_without_a_library_key_are_rejected(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    for key in [None, Some("not a key")] {
        app.patch(format!("/boards/{}/elements", board.id))
            .acting_as(&user)
            .json(json!({ "upserts": { "fn": icon("fn", key) } }))
            .await
            .assert_invalid(&["upserts.fn"]);
    }

    Ok(())
}

#[laravel::test]
async fn smart_connectors_keep_their_pinned_ports(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let connector = json!({
        "id": "c", "type": "connector", "from": "a", "to": "b", "label": "", "stroke": "#4b5563",
        "dashed": false, "arrow": "end", "routing": "smart", "fromPort": "bottom", "toPort": "left", "z": 2
    });

    app.patch(format!("/boards/{}/elements", board.id))
        .acting_as(&user)
        .json(json!({ "upserts": { "c": connector } }))
        .await
        .assert_no_content();

    let board = Board::find_or_fail(board.id).await?;
    assert_eq!(board.elements["c"]["routing"], "smart");
    assert_eq!(board.elements["c"]["fromPort"], "bottom");
    assert_eq!(board.elements["c"]["toPort"], "left");

    Ok(())
}

#[laravel::test]
async fn grouping_and_ungrouping_replace_the_elements(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let url = format!("/boards/{}/elements", board.id);
    let mut a = sticky("a", "API");
    a["groupId"] = json!("g1");
    let mut c = sticky("c", "Cache");
    c["groupId"] = json!("g1");

    app.patch(&url)
        .acting_as(&user)
        .json(json!({ "upserts": { "a": a, "c": c } }))
        .await
        .assert_no_content();

    let grouped = Board::find_or_fail(board.id).await?;
    assert_eq!(grouped.elements["a"]["groupId"], "g1");
    assert_eq!(grouped.elements["c"]["groupId"], "g1");

    app.patch(&url)
        .acting_as(&user)
        .json(json!({ "upserts": { "a": sticky("a", "API"), "c": sticky("c", "Cache") } }))
        .await
        .assert_no_content();

    let ungrouped = Board::find_or_fail(board.id).await?;
    assert!(ungrouped.elements["a"].get("groupId").is_none());
    assert!(ungrouped.elements["c"].get("groupId").is_none());

    Ok(())
}
