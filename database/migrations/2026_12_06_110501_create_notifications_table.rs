use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("notifications", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.foreign_id("actor_id").references("users").cascade_on_delete();
            table.foreign_id("board_id").constrained().cascade_on_delete();
            table.foreign_id("comment_id").constrained().cascade_on_delete();
            table.string("kind").length(16);
            table.timestamp("read_at").nullable();
            table.timestamps();

            table.index(["user_id", "read_at"]);
        })
        .await
}
