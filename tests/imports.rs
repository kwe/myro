mod support;

use app::models::{Board, Role, User};
use laravel::testing::prelude::*;
use serde_json::Value;

use support::{board_for, member_of};

const DRAWIO: &str = include_str!("fixtures/checkout.drawio");
const DRAWIO_COMPRESSED: &str = include_str!("fixtures/checkout-compressed.drawio");
const MERMAID: &str = include_str!("fixtures/platform.mmd");

fn by_text<'a>(elements: &'a Value, text: &str) -> &'a Value {
    elements
        .as_object()
        .unwrap()
        .values()
        .find(|e| e["text"] == text)
        .unwrap_or_else(|| panic!("no shape labelled {text:?}"))
}

fn connectors(elements: &Value) -> Vec<&Value> {
    elements
        .as_object()
        .unwrap()
        .values()
        .filter(|e| e["type"] == "connector")
        .collect()
}

#[laravel::test]
async fn drawio_files_import_as_shapes_and_connectors(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    for source in [DRAWIO, DRAWIO_COMPRESSED] {
        let response = app
            .post(format!("/boards/{}/imports", board.id))
            .acting_as(&user)
            .json(json!({ "source": source }))
            .await;
        let elements = &response.assert_ok().json()["elements"];

        let lane = by_text(elements, "Payments");
        let web = by_text(elements, "Web app");
        let stripe = by_text(elements, "Stripe");
        let db = by_text(elements, "Orders");

        assert_eq!(lane["kind"], "frame");
        assert_eq!(
            (web["kind"].as_str(), web["fill"].as_str()),
            (Some("rounded"), Some("#dae8fc"))
        );
        assert_eq!(stripe["kind"], "ellipse");
        // Shapes inside the swimlane are placed relative to it.
        assert_eq!((stripe["x"].as_f64(), stripe["y"].as_f64()), (Some(360.0), Some(80.0)));
        assert_eq!(
            (db["kind"].as_str(), db["fill"].as_str()),
            (Some("cylinder"), Some("transparent"))
        );

        let lines = connectors(elements);
        assert_eq!(lines.len(), 2, "the line with a loose end and the loop are skipped");

        let charge = lines
            .iter()
            .find(|c| c["label"] == "charge")
            .expect("label from the edge's child cell");
        assert_eq!((&charge["from"], &charge["to"]), (&web["id"], &stripe["id"]));
        assert_eq!(
            (charge["dashed"].as_bool(), charge["routing"].as_str()),
            (Some(true), Some("smart"))
        );

        let save = lines.iter().find(|c| c["label"] == "save").unwrap();
        assert_eq!(
            (&save["from"], &save["to"], save["arrow"].as_str()),
            (&db["id"], &stripe["id"], Some("end"))
        );
        assert_eq!(save["routing"], "straight", "a plain draw.io line stays straight");
    }

    Ok(())
}

#[laravel::test]
async fn mermaid_flowcharts_import_with_a_layout(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    let response = app
        .post(format!("/boards/{}/imports", board.id))
        .acting_as(&user)
        .json(json!({ "source": MERMAID }))
        .await;
    let elements = &response.assert_ok().json()["elements"];

    let clients = by_text(elements, "Clients");
    let web = by_text(elements, "Web app");
    let gateway = by_text(elements, "API gateway");
    let bus = by_text(elements, "Event bus");

    assert_eq!(clients["kind"], "frame");
    assert_eq!(gateway["kind"], "hexagon");
    assert_eq!(
        (bus["kind"].as_str(), bus["fill"].as_str()),
        (Some("cylinder"), Some("#e0f2fe"))
    );
    assert!(gateway["x"].as_f64() > web["x"].as_f64(), "LR flows left to right");
    assert!(
        web["x"].as_f64() > clients["x"].as_f64(),
        "the frame surrounds its nodes"
    );

    let lines = connectors(elements);
    assert_eq!(lines.len(), 6);
    assert!(lines.iter().any(|c| c["label"] == "REST"));
    assert!(lines.iter().any(|c| c["label"] == "events" && c["dashed"] == true));
    assert!(lines.iter().all(|c| c["routing"] == "smart"));

    Ok(())
}

#[laravel::test]
async fn importing_leaves_the_board_unchanged(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;

    app.post(format!("/boards/{}/imports", board.id))
        .acting_as(&user)
        .json(json!({ "source": MERMAID }))
        .await
        .assert_ok();

    let board = Board::find_or_fail(board.id).await?;
    assert_eq!(board.elements.as_object().unwrap().len(), 2);

    Ok(())
}

#[laravel::test]
async fn unreadable_diagrams_are_rejected(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let board = board_for(&user).await?;
    let url = format!("/boards/{}/imports", board.id);

    for source in [
        "",
        "sequenceDiagram\n  Alice->>Bob: Hi",
        "<mxfile><diagram>not base64!</diagram></mxfile>",
        "<mxGraphModel><root><mxCell id=\"0\"/></root></mxGraphModel>",
        "<!DOCTYPE x [<!ENTITY a \"aaaa\">]><mxGraphModel/>",
        &format!("flowchart TD\n{}", "subgraph s\nn\nend\n".repeat(201)),
    ] {
        app.post(&url)
            .acting_as(&user)
            .json(json!({ "source": source }))
            .await
            .assert_invalid(&["source"]);
    }

    Ok(())
}

#[laravel::test]
async fn only_editors_can_import(app: Application) -> laravel::Result<()> {
    let owner = User::factory().create().await?;
    let stranger = User::factory().create().await?;
    let board = board_for(&owner).await?;
    let url = format!("/boards/{}/imports", board.id);

    app.post(&url)
        .acting_as(&stranger)
        .json(json!({ "source": MERMAID }))
        .await
        .assert_not_found();

    for role in [Role::Viewer, Role::Commenter] {
        let member = member_of(&board, role).await?;
        app.post(&url)
            .acting_as(&member)
            .json(json!({ "source": MERMAID }))
            .await
            .assert_forbidden();
    }

    let editor = member_of(&board, Role::Editor).await?;
    app.post(&url)
        .acting_as(&editor)
        .json(json!({ "source": MERMAID }))
        .await
        .assert_ok();

    Ok(())
}
