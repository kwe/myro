use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("boards", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("name");
            table.jsonb("elements").default("{}");
            table.string("share_token").length(40).unique();
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("board_user", |table| {
            table.foreign_id("board_id").constrained().cascade_on_delete();
            table.foreign_id("user_id").constrained().cascade_on_delete();

            table.unique(["board_id", "user_id"]);
        })
        .await
}
