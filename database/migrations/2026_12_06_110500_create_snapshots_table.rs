use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("snapshots", |table| {
            table.id();
            table.foreign_id("board_id").constrained().cascade_on_delete();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("name").length(120);
            table.jsonb("elements");
            table.timestamps();

            table.index(["board_id", "created_at"]);
        })
        .await
}
