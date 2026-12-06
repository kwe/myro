use laravel::db::AnyTransaction;

// Before the review fixes, a blank shape text or connector label was stored as null, because the
// ConvertEmptyStringsToNull middleware ran before the element was saved. Writes store "" now, but
// boards and snapshots from then still hold null, and the client calls string methods on these fields.

// `tx.query` only takes literal SQL, so build one statement per table at compile time.
macro_rules! fill_nulls {
    ($table:literal) => {
        concat!(
            "UPDATE ",
            $table,
            "
             SET elements = (
                 SELECT jsonb_object_agg(
                     key,
                     CASE
                         WHEN value->>'type' = 'shape' AND value->'text' = 'null'::jsonb
                             THEN jsonb_set(value, '{text}', '\"\"'::jsonb)
                         WHEN value->>'type' = 'connector' AND value->'label' = 'null'::jsonb
                             THEN jsonb_set(value, '{label}', '\"\"'::jsonb)
                         ELSE value
                     END
                 )
                 FROM jsonb_each(elements)
             )
             WHERE jsonb_typeof(elements) = 'object'
               AND EXISTS (
                   SELECT 1 FROM jsonb_each(elements) AS element
                   WHERE (element.value->>'type' = 'shape' AND element.value->'text' = 'null'::jsonb)
                      OR (element.value->>'type' = 'connector' AND element.value->'label' = 'null'::jsonb)
               )"
        )
    };
}

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.query(fill_nulls!("boards")).statement().await?;
    tx.query(fill_nulls!("snapshots")).statement().await?;

    Ok(())
}
