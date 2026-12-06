use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::prelude::*;

use crate::http::handlers::{
    board_elements, board_favorites, board_folders, board_imports, board_invites, board_members, board_public_links,
    board_snapshots, board_tags, boards, comment_resolutions, comments, folders, notification_reads, notifications,
    public_board_versions, public_boards, registrations, sessions, welcome,
};

pub fn routes(route: &mut Router) {
    route.get("/", welcome::show);
    route.get("/public/{token}", public_boards::show);
    route.get("/public/{token}/version", public_board_versions::show);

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

        route.post("/boards/{board}/favorite", board_favorites::store);
        route.delete("/boards/{board}/favorite", board_favorites::destroy);
        route.put("/boards/{board}/folder", board_folders::update);
        route.put("/boards/{board}/tags", board_tags::update);

        route.post("/folders", folders::store);
        route.patch("/folders/{folder}", folders::update);
        route.delete("/folders/{folder}", folders::destroy);

        route.get("/boards/{board}/elements", board_elements::show);
        route.patch("/boards/{board}/elements", board_elements::update);
        route.post("/boards/{board}/imports", board_imports::store);

        route.get("/boards/{board}/snapshots", board_snapshots::index);
        route.post("/boards/{board}/snapshots", board_snapshots::store);
        route.scope_bindings().group(|route| {
            route.get("/boards/{board}/snapshots/{snapshot}", board_snapshots::show);
            route.delete("/boards/{board}/snapshots/{snapshot}", board_snapshots::destroy);
        });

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

        route.patch("/boards/{board}/members/{user}", board_members::update);
        route.delete("/boards/{board}/members/{user}", board_members::destroy);

        route.post("/boards/{board}/invite", board_invites::store);
        route.patch("/boards/{board}/invite", board_invites::update);
        route.post("/boards/{board}/public-link", board_public_links::store);
        route.delete("/boards/{board}/public-link", board_public_links::destroy);

        route.get("/invites/{token}", board_invites::show);
    });

    route.fallback(async || laravel::abort(404));
}
