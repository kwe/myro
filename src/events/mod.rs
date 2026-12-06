use laravel::event::Event;

use crate::models::Comment;

#[derive(Event)]
#[event(broadcast(name = "CommentPosted", presence = "boards.{board_id}"))]
pub struct CommentPosted {
    pub board_id: u64,
    pub comment: Comment,
}

#[derive(Event)]
#[event(broadcast(name = "CommentDeleted", presence = "boards.{board_id}"))]
pub struct CommentDeleted {
    pub board_id: u64,
    pub comment_id: u64,
}

#[derive(Event)]
#[event(broadcast(name = "CommentUpdated", presence = "boards.{board_id}"))]
pub struct CommentUpdated {
    pub board_id: u64,
    pub comment: Comment,
}

#[derive(Event)]
#[event(broadcast(name = "NotificationCreated", private = "users.{user_id}"))]
pub struct NotificationCreated {
    pub user_id: u64,
    pub notification_id: u64,
}
