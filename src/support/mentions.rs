/// The ids of the people whose `@Name` appears in `body`. At each `@` the longest matching name wins and must
/// end at a word boundary, so `@Anna` never mentions Ann and `@Annabel` mentions nobody.
pub fn mentioned_in<'a>(body: &str, people: impl IntoIterator<Item = (u64, &'a str)>) -> Vec<u64> {
    let mut people: Vec<(u64, &str)> = people.into_iter().filter(|(_, name)| !name.is_empty()).collect();
    people.sort_by_key(|(_, name)| std::cmp::Reverse(name.len()));

    let mut found = Vec::new();

    for (at, _) in body.match_indices('@') {
        let rest = &body[at + 1..];

        let Some((_, name)) = people.iter().find(|(_, name)| {
            rest.starts_with(name) && !rest[name.len()..].starts_with(|c: char| c.is_alphanumeric() || c == '_')
        }) else {
            continue;
        };

        for (id, other) in &people {
            if other == name && !found.contains(id) {
                found.push(*id);
            }
        }
    }

    found
}
