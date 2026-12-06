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
