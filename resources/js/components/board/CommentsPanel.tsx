import { router } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { initials, memberColor } from '../../lib/colors';
import type { BoardElement, Comment, User } from '../../types';
import { MentionInput, MentionText } from '../comments/MentionInput';
import { timeAgo } from '../NotificationBell';

interface Props {
    boardId: number;
    me: User;
    isOwner: boolean;
    canComment: boolean;
    comments: Comment[];
    members: User[];
    target: BoardElement | null;
    highlightId: number | null;
    elementLabel: (id: string) => string;
    onFocusElement: (id: string) => void;
    onClose: () => void;
}

export function CommentsPanel({
    boardId,
    me,
    isOwner,
    canComment,
    comments,
    members,
    target,
    highlightId,
    elementLabel,
    onFocusElement,
    onClose,
}: Props) {
    const [body, setBody] = useState('');
    const [posting, setPosting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const highlighted = comments.find((c) => c.id === highlightId);
    const highlightedThread = highlighted?.parent_id
        ? comments.find((c) => c.id === highlighted.parent_id)
        : highlighted;
    const [showResolved, setShowResolved] = useState(Boolean(highlightedThread?.resolved_at));

    const { open, resolved, replies } = useMemo(() => {
        const replies = new Map<number, Comment[]>();
        comments.forEach((c) => {
            if (c.parent_id) {
                replies.set(c.parent_id, [...(replies.get(c.parent_id) ?? []), c]);
            }
        });

        const threads = comments.filter((c) => !c.parent_id && (!target || c.element_id === target.id));

        return {
            open: threads.filter((c) => !c.resolved_at),
            resolved: threads.filter((c) => c.resolved_at),
            replies,
        };
    }, [comments, target]);

    const post = (data: { body: string; parent_id: number | null }, done: () => void) => {
        setPosting(true);
        router.post(
            `/boards/${boardId}/comments`,
            {
                ...data,
                element_id: target?.id ?? null,
            },
            {
                preserveScroll: true,
                preserveState: true,
                only: ['comments'],
                onSuccess: done,
                onError: (errors) => setError(errors.body ?? errors.parent_id ?? null),
                onFinish: () => setPosting(false),
            },
        );
    };

    const submit = (event?: FormEvent) => {
        event?.preventDefault();
        if (body.trim()) {
            post({ body, parent_id: null }, () => {
                setBody('');
                setError(null);
            });
        }
    };

    const threadProps = {
        boardId,
        me,
        isOwner,
        canComment,
        members,
        replies,
        highlightId,
        showElement: !target,
        elementLabel,
        onFocusElement,
        post,
        posting,
    };

    return (
        <aside
            className="flex h-full w-80 shrink-0 flex-col border-l border-slate-200 bg-white"
            onPointerDown={(event) => event.stopPropagation()}
        >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <div>
                    <h2 className="text-sm font-semibold text-slate-800">Comments</h2>
                    <p className="text-xs text-slate-500">
                        {target ? `On “${elementLabel(target.id)}”` : 'Whole board'}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    aria-label="Close comments"
                >
                    ✕
                </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
                {open.length === 0 && (
                    <p className="text-sm text-slate-400">
                        {resolved.length > 0
                            ? 'Every thread here is resolved.'
                            : target
                              ? 'No comments on this element yet.'
                              : 'No comments yet. Select an element to comment on it.'}
                    </p>
                )}
                {open.map((thread) => (
                    <Thread key={thread.id} thread={thread} {...threadProps} />
                ))}

                {resolved.length > 0 && (
                    <button
                        type="button"
                        onClick={() => setShowResolved((value) => !value)}
                        className="flex w-full items-center gap-2 pt-1 text-xs font-medium text-slate-500 hover:text-slate-700"
                    >
                        <span className={`transition ${showResolved ? 'rotate-90' : ''}`}>▸</span>
                        Resolved ({resolved.length})
                    </button>
                )}
                {showResolved && resolved.map((thread) => <Thread key={thread.id} thread={thread} {...threadProps} />)}
            </div>

            {!canComment && (
                <p className="border-t border-slate-200 p-3 text-xs text-slate-500">
                    You have view-only access, so you can read comments but not add them.
                </p>
            )}

            {canComment && (
                <form onSubmit={submit} className="border-t border-slate-200 p-3">
                    <MentionInput
                        value={body}
                        onChange={setBody}
                        onSubmit={submit}
                        members={members.filter((m) => m.id !== me.id)}
                        placeholder={
                            target
                                ? 'Comment on this element… Use @ to mention'
                                : 'Comment on the board… Use @ to mention'
                        }
                    />
                    {error && <p className="text-xs text-red-600">{error}</p>}
                    <div className="mt-2 flex justify-end">
                        <button
                            type="submit"
                            disabled={posting || !body.trim()}
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                        >
                            Comment
                        </button>
                    </div>
                </form>
            )}
        </aside>
    );
}

interface ThreadProps {
    thread: Comment;
    boardId: number;
    me: User;
    isOwner: boolean;
    canComment: boolean;
    members: User[];
    replies: Map<number, Comment[]>;
    highlightId: number | null;
    showElement: boolean;
    elementLabel: (id: string) => string;
    onFocusElement: (id: string) => void;
    post: (data: { body: string; parent_id: number | null }, done: () => void) => void;
    posting: boolean;
}

function Thread({
    thread,
    boardId,
    me,
    isOwner,
    canComment,
    members,
    replies,
    highlightId,
    showElement,
    elementLabel,
    onFocusElement,
    post,
    posting,
}: ThreadProps) {
    const ref = useRef<HTMLElement>(null);
    const [replying, setReplying] = useState(false);
    const [reply, setReply] = useState('');
    const children = replies.get(thread.id) ?? [];
    const isHighlighted = highlightId === thread.id || children.some((c) => c.id === highlightId);
    const resolved = Boolean(thread.resolved_at);

    useEffect(() => {
        if (isHighlighted) {
            ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
    }, [isHighlighted]);

    const options = { preserveScroll: true, preserveState: true, only: ['comments'] };
    const toggleResolved = () => {
        const url = `/boards/${boardId}/comments/${thread.id}/resolution`;
        if (resolved) {
            router.delete(url, options);
        } else {
            router.post(url, {}, options);
        }
    };

    const sendReply = () => {
        if (reply.trim()) {
            post({ body: reply, parent_id: thread.id }, () => {
                setReply('');
                setReplying(false);
            });
        }
    };

    return (
        <article
            ref={ref}
            className={`rounded-lg border p-3 transition ${isHighlighted ? 'border-indigo-300 ring-2 ring-indigo-100' : 'border-transparent'} ${resolved ? 'bg-slate-50/60 opacity-75' : 'bg-slate-50'}`}
        >
            <Entry
                comment={thread}
                replyCount={children.length}
                boardId={boardId}
                me={me}
                isOwner={isOwner}
                members={members}
                action={
                    canComment && (
                        <button
                            type="button"
                            onClick={toggleResolved}
                            title={resolved ? 'Reopen thread' : 'Resolve thread'}
                            className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${resolved ? 'text-slate-500 hover:bg-slate-200' : 'text-emerald-700 hover:bg-emerald-50'}`}
                        >
                            {resolved ? 'Reopen' : '✓ Resolve'}
                        </button>
                    )
                }
            />

            {showElement && thread.element_id && (
                <button
                    type="button"
                    onClick={() => onFocusElement(thread.element_id!)}
                    className="mt-1 block text-[11px] text-indigo-600 hover:underline"
                >
                    On “{elementLabel(thread.element_id)}”
                </button>
            )}

            {children.length > 0 && (
                <div className="mt-2 space-y-2 border-l-2 border-slate-200 pl-3">
                    {children.map((child) => (
                        <Entry
                            key={child.id}
                            comment={child}
                            boardId={boardId}
                            me={me}
                            isOwner={isOwner}
                            members={members}
                        />
                    ))}
                </div>
            )}

            {resolved && thread.resolved_by && (
                <p className="mt-2 text-[11px] text-slate-500">
                    Resolved by {thread.resolved_by.id === me.id ? 'you' : thread.resolved_by.name}
                    {thread.resolved_at && ` · ${timeAgo(thread.resolved_at)}`}
                </p>
            )}

            {!canComment ? null : replying ? (
                <div className="mt-2">
                    <MentionInput
                        value={reply}
                        onChange={setReply}
                        onSubmit={sendReply}
                        members={members.filter((m) => m.id !== me.id)}
                        placeholder="Reply… Use @ to mention"
                        rows={2}
                        autoFocus
                    />
                    <div className="mt-1 flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={() => setReplying(false)}
                            className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-200"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={sendReply}
                            disabled={posting || !reply.trim()}
                            className="rounded bg-indigo-600 px-2 py-1 text-xs font-medium text-white disabled:opacity-50"
                        >
                            Reply
                        </button>
                    </div>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={() => setReplying(true)}
                    className="mt-2 block text-[11px] font-medium text-slate-500 hover:text-indigo-600"
                >
                    Reply{children.length > 0 && ` · ${children.length} ${children.length === 1 ? 'reply' : 'replies'}`}
                </button>
            )}
        </article>
    );
}

interface EntryProps {
    comment: Comment;
    boardId: number;
    me: User;
    isOwner: boolean;
    members: User[];
    replyCount?: number;
    action?: ReactNode;
}

function Entry({ comment, boardId, me, isOwner, members, replyCount = 0, action }: EntryProps) {
    const remove = () => {
        const label = comment.parent_id
            ? 'this reply'
            : replyCount > 0
              ? `this thread and its ${replyCount === 1 ? 'reply' : `${replyCount} replies`} from everyone`
              : 'this comment';
        if (window.confirm(`Delete ${label}?`)) {
            router.delete(`/boards/${boardId}/comments/${comment.id}`, {
                preserveScroll: true,
                preserveState: true,
                only: ['comments'],
            });
        }
    };

    return (
        <div className="group">
            <div className="mb-1 flex items-center gap-2">
                <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                    style={{ background: memberColor(comment.user_id) }}
                >
                    {initials(comment.user?.name ?? '?')}
                </span>
                <span className="truncate text-xs font-medium text-slate-700">{comment.user?.name}</span>
                <time
                    className="shrink-0 text-[11px] text-slate-400"
                    title={new Date(comment.created_at).toLocaleString()}
                >
                    {timeAgo(comment.created_at)}
                </time>
                <span className="ml-auto flex items-center gap-1">
                    {(comment.user_id === me.id || isOwner) && (
                        <button
                            type="button"
                            onClick={remove}
                            className="text-[11px] text-slate-400 opacity-0 group-hover:opacity-100 hover:text-red-600"
                        >
                            Delete
                        </button>
                    )}
                    {action}
                </span>
            </div>
            <p className="text-sm whitespace-pre-wrap text-slate-700">
                <MentionText body={comment.body} members={members} me={me} />
            </p>
        </div>
    );
}
