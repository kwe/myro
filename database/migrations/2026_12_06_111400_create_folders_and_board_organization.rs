use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("folders", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("name");
            table.timestamps();

            table.unique(["user_id", "name"]);
        })
        .await?;

    tx.schema()
        .alter("board_user", |table| {
            table.foreign_id("folder_id").nullable().constrained().null_on_delete();
            table.timestamp("favorited_at").nullable();
        })
        .await?;

    tx.schema()
        .alter("boards", |table| {
            table.jsonb("tags").default("[]");
        })
        .await
}
