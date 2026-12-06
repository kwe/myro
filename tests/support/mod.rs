use app::models::{Board, Role, User};
use laravel::model::create;
use laravel::str;
use serde_json::{Value, json};

pub async fn board_for(user: &User) -> laravel::Result<Board> {
    let elements = json!({
        "a": { "id": "a", "type": "shape", "kind": "rect", "x": 0, "y": 0, "w": 100, "h": 50, "text": "API", "fill": "#fff", "stroke": "#000", "fontSize": 14, "z": 1 },
        "b": { "id": "b", "type": "shape", "kind": "cylinder", "x": 200, "y": 0, "w": 100, "h": 80, "text": "DB", "fill": "#fff", "stroke": "#000", "fontSize": 14, "z": 2 }
    });

    let board = create!(Board {
        user: user,
        name: "Platform",
        elements,
        share_token: str::random(40),
    })
    .await?;

    board.members().attach(user).await?;

    Ok(board)
}

#[allow(dead_code)]
pub fn sticky(id: &str, text: &str) -> Value {
    json!({
        "id": id, "type": "shape", "kind": "sticky", "x": 0, "y": 0, "w": 170, "h": 150,
        "text": text, "fill": "#fef08a", "stroke": "#1f2937", "fontSize": 15, "z": 1
    })
}

#[allow(dead_code)]
pub async fn member_of(board: &Board, role: Role) -> laravel::Result<User> {
    let user = User::factory().create().await?;
    board.add_member(&user, role).await?;

    Ok(user)
}
