use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("board_user", |table| {
            table.string("role").length(16).default("editor");
        })
        .await?;

    tx.schema()
        .alter("boards", |table| {
            table.string("invite_role").length(16).default("editor");
            table.string("public_token").length(40).nullable().unique();
            table.integer("channel_epoch").default(0);
        })
        .await
}
