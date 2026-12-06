import { router, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';

import { initials, memberColor } from '../../lib/colors';
import type { BoardElement, Comment, User } from '../../types';

interface Props {
    boardId: number;
    me: User;
    isOwner: boolean;
    canComment: boolean;
    comments: Comment[];
    target: BoardElement | null;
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
    target,
    elementLabel,
    onFocusElement,
    onClose,
}: Props) {
    const form = useForm({ body: '', element_id: target?.id ?? null });
    const visible = target ? comments.filter((c) => c.element_id === target.id) : comments;

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({ ...data, element_id: target?.id ?? null }));
        form.post(`/boards/${boardId}/comments`, {
            preserveScroll: true,
            preserveState: true,
            only: ['comments'],
            onSuccess: () => form.reset('body'),
        });
    };

    const remove = (comment: Comment) => {
        router.delete(`/boards/${boardId}/comments/${comment.id}`, {
            preserveScroll: true,
            preserveState: true,
            only: ['comments'],
        });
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

            <ol className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
                {visible.length === 0 && (
                    <li className="text-sm text-slate-400">
                        {target
                            ? 'No comments on this element yet.'
                            : 'No comments yet. Select an element to comment on it.'}
                    </li>
                )}
                {visible.map((comment) => (
                    <li key={comment.id} className="group rounded-lg bg-slate-50 p-3">
                        <div className="mb-1 flex items-center gap-2">
                            <span
                                className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                                style={{ background: memberColor(comment.user_id) }}
                            >
                                {initials(comment.user?.name ?? '?')}
                            </span>
                            <span className="text-xs font-medium text-slate-700">{comment.user?.name}</span>
                            <time className="text-[11px] text-slate-400">
                                {new Date(comment.created_at).toLocaleString()}
                            </time>
                            {(comment.user_id === me.id || isOwner) && (
                                <button
                                    type="button"
                                    onClick={() => remove(comment)}
                                    className="ml-auto text-[11px] text-slate-400 opacity-0 group-hover:opacity-100 hover:text-red-600"
                                >
                                    Delete
                                </button>
                            )}
                        </div>
                        <p className="text-sm whitespace-pre-wrap text-slate-700">{comment.body}</p>
                        {!target && comment.element_id && (
                            <button
                                type="button"
                                onClick={() => onFocusElement(comment.element_id!)}
                                className="mt-1 text-[11px] text-indigo-600 hover:underline"
                            >
                                On “{elementLabel(comment.element_id)}”
                            </button>
                        )}
                    </li>
                ))}
            </ol>

            {!canComment && (
                <p className="border-t border-slate-200 p-3 text-xs text-slate-500">
                    You have view-only access, so you can read comments but not add them.
                </p>
            )}

            {canComment && (
                <form onSubmit={submit} className="border-t border-slate-200 p-3">
                    <textarea
                        value={form.data.body}
                        onChange={(event) => form.setData('body', event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                                submit(event);
                            }
                        }}
                        rows={3}
                        placeholder={target ? 'Comment on this element…' : 'Comment on the board…'}
                        className="w-full resize-none rounded-lg border border-slate-200 p-2 text-sm outline-none focus:border-indigo-400"
                    />
                    {form.errors.body && <p className="text-xs text-red-600">{form.errors.body}</p>}
                    <div className="mt-2 flex justify-end">
                        <button
                            type="submit"
                            disabled={form.processing || !form.data.body.trim()}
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
