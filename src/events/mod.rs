use laravel::event::Event;

use crate::models::{Comment, Role};

#[derive(Event)]
#[event(broadcast(name = "CommentPosted", presence = "boards.{board_id}.{channel_epoch}"))]
pub struct CommentPosted {
    pub board_id: u64,
    #[event(skip)]
    pub channel_epoch: u64,
    pub comment: Comment,
}

#[derive(Event)]
#[event(broadcast(name = "CommentDeleted", presence = "boards.{board_id}.{channel_epoch}"))]
pub struct CommentDeleted {
    pub board_id: u64,
    #[event(skip)]
    pub channel_epoch: u64,
    pub comment_id: u64,
}

/// A member joined, changed role or left; `role` is `None` once they no longer belong to the board.
#[derive(Event)]
#[event(broadcast(name = "MembershipChanged", presence = "boards.{board_id}.{channel_epoch}"))]
pub struct MembershipChanged {
    pub board_id: u64,
    #[event(skip)]
    pub channel_epoch: u64,
    pub user_id: u64,
    pub role: Option<Role>,
}

#[derive(Event)]
#[event(broadcast(name = "CommentUpdated", presence = "boards.{board_id}.{channel_epoch}"))]
pub struct CommentUpdated {
    pub board_id: u64,
    #[event(skip)]
    pub channel_epoch: u64,
    pub comment: Comment,
}

#[derive(Event)]
#[event(broadcast(name = "NotificationCreated", private = "users.{user_id}"))]
pub struct NotificationCreated {
    pub user_id: u64,
    pub notification_id: u64,
}
