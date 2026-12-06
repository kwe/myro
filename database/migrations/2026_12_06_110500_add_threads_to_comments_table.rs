use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("comments", |table| {
            table.foreign_id("parent_id").nullable().references("comments").cascade_on_delete();
            table.timestamp("resolved_at").nullable();
            table.foreign_id("resolved_by_id").nullable().references("users").null_on_delete();

            table.index(["parent_id"]);
        })
        .await
}
