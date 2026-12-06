use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::prelude::*;

use crate::http::handlers::{
    board_elements, board_invites, boards, comment_resolutions, comments, notification_reads, notifications,
    registrations, sessions, welcome,
};

pub fn routes(route: &mut Router) {
    route.get("/", welcome::show);

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/login", sessions::create);
        route.post("/login", sessions::store);
        route.get("/register", registrations::create);
        route.post("/register", registrations::store);
    });

    route.middleware(Authenticate).group(|route| {
        route.post("/logout", sessions::destroy);

        route.get("/boards", boards::index);
        route.post("/boards", boards::store);
        route.get("/boards/{board}", boards::show);
        route.patch("/boards/{board}", boards::update);
        route.delete("/boards/{board}", boards::destroy);

        route.get("/boards/{board}/elements", board_elements::show);
        route.patch("/boards/{board}/elements", board_elements::update);

        route.post("/boards/{board}/comments", comments::store);
        route
            .delete("/boards/{board}/comments/{comment}", comments::destroy)
            .scope_bindings();
        route
            .post(
                "/boards/{board}/comments/{comment}/resolution",
                comment_resolutions::store,
            )
            .scope_bindings();
        route
            .delete(
                "/boards/{board}/comments/{comment}/resolution",
                comment_resolutions::destroy,
            )
            .scope_bindings();

        route.patch("/notifications/{notification}", notifications::update);
        route.post("/notifications/read", notification_reads::store);

        route.get("/invites/{token}", board_invites::show);
    });

    route.fallback(async || laravel::abort(404));
}
