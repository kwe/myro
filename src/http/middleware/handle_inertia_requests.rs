use laravel::inertia::{self, Props, props};
use laravel::prelude::*;
use serde_json::{Value, json};

use crate::models::{Notification, User};

pub struct HandleInertiaRequests;

impl inertia::Middleware for HandleInertiaRequests {
    async fn share(&self, request: &Request) -> laravel::Result<Props> {
        let user: Option<User> = request.user().await?;

        let recipient = user.clone();
        let notifications = inertia::lazy(async move || -> laravel::Result<Value> {
            let Some(user) = recipient else {
                return Ok(json!({ "items": [], "unread": 0 }));
            };

            Ok(json!({
                "items": Notification::recent_for(&user).await?,
                "unread": Notification::unread_count_for(&user).await?,
            }))
        });

        let user = user.map(|user| json!({ "id": user.id, "name": user.name, "email": user.email }));

        Ok(props! {
            name => laravel::config().app.name.clone(),
            auth => json!({ "user": user }),
            notifications => notifications,
            status => request.session().ok().and_then(|session| session.get::<String>("status")),
        })
    }

    fn error_page(&self) -> Option<&str> {
        Some("Error")
    }
}
