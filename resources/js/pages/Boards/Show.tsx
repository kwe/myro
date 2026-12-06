import { Head, Link, router, usePage } from '@inertiajs/react';
import { useConnectionStatus } from '@laravel/echo-react';
import { useEffect, useMemo, useState } from 'react';

import { CommentsPanel } from '../../components/board/CommentsPanel';
import { Editor } from '../../components/board/Editor';
import { icons } from '../../components/board/icons';
import { Logo } from '../../components/Logo';
import { NotificationBell } from '../../components/NotificationBell';
import { initials, memberColor } from '../../lib/colors';
import { useBoardSync, type SaveStatus } from '../../lib/useBoardSync';
import type { Board, Comment, SharedProps, User } from '../../types';

interface Props {
    board: Board;
    comments: Comment[];
    members: User[];
    share_url: string;
    is_owner: boolean;
}

export default function Show({ board, comments, members, share_url, is_owner }: Props) {
    const { auth } = usePage<SharedProps>().props;
    const me = auth.user as User;
    const sync = useBoardSync(board.id, me, board.elements ?? {});
    const [selection, setSelection] = useState<string[]>([]);
    const [highlightId, setHighlightId] = useState<number | null>(() => {
        const id = Number(new URLSearchParams(window.location.search).get('comment'));
        return Number.isFinite(id) && id > 0 ? id : null;
    });
    const [commentsOpen, setCommentsOpen] = useState(comments.length > 0 || highlightId !== null);
    const [name, setName] = useState(board.name);
    const [copied, setCopied] = useState(false);
    const connection = useConnectionStatus();

    const openThreads = useMemo(() => comments.filter((c) => !c.parent_id && !c.resolved_at), [comments]);

    const commentCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        openThreads.forEach((c) => {
            if (c.element_id) {
                counts[c.element_id] = (counts[c.element_id] ?? 0) + 1;
            }
        });
        return counts;
    }, [openThreads]);

    // A notification links here with ?comment=ID: select its element so the panel shows the thread...
    useEffect(() => {
        if (highlightId === null) {
            return;
        }

        const comment = comments.find((c) => c.id === highlightId);
        const thread = comment?.parent_id ? comments.find((c) => c.id === comment.parent_id) : comment;

        setSelection(thread?.element_id && sync.elements[thread.element_id] ? [thread.element_id] : []);
        window.history.replaceState(window.history.state, '', window.location.pathname);
    }, [highlightId]);

    const target = selection.length === 1 ? (sync.elements[selection[0]] ?? null) : null;

    const elementLabel = (id: string) => {
        const element = sync.elements[id];

        if (!element) {
            return 'deleted element';
        }

        const text = element.type === 'shape' ? element.text : element.label;

        return text.trim().split('\n')[0]?.slice(0, 40) || (element.type === 'shape' ? element.kind : 'connector');
    };

    const rename = () => {
        if (name.trim() && name !== board.name) {
            router.patch(
                `/boards/${board.id}`,
                { name },
                { preserveState: true, preserveScroll: true, only: ['board'] },
            );
        }
    };

    const share = async () => {
        await navigator.clipboard.writeText(share_url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
    };

    const others = sync.members.filter((m) => m.id !== me.id);

    return (
        <>
            <Head title={board.name} />

            <div className="flex h-screen flex-col bg-white text-slate-800">
                <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 px-4">
                    <Link href="/boards" className="text-slate-800">
                        <Logo />
                    </Link>
                    <span className="text-slate-300">/</span>
                    <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        onBlur={rename}
                        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                        className="w-64 rounded px-2 py-1 font-medium outline-none hover:bg-slate-100 focus:bg-slate-100"
                        aria-label="Board name"
                    />
                    <SaveIndicator status={sync.status} connection={connection} />

                    <div className="ml-auto flex items-center gap-3">
                        <div className="flex -space-x-2">
                            {[me, ...others].map((member) => (
                                <span
                                    key={member.id}
                                    title={member.id === me.id ? `${member.name} (you)` : member.name}
                                    className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white"
                                    style={{ background: memberColor(member.id) }}
                                >
                                    {initials(member.name)}
                                </span>
                            ))}
                        </div>
                        <button
                            type="button"
                            onClick={() => setCommentsOpen((open) => !open)}
                            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ${commentsOpen ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-slate-100'}`}
                        >
                            {icons.comment}
                            {openThreads.length}
                        </button>
                        <NotificationBell me={me} />
                        <button
                            type="button"
                            onClick={() => void share()}
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
                        >
                            {copied ? 'Invite link copied' : 'Share'}
                        </button>
                    </div>
                </header>

                <div className="flex min-h-0 flex-1">
                    <div className="min-w-0 flex-1">
                        <Editor
                            elements={sync.elements}
                            elementsRef={sync.elementsRef}
                            change={sync.change}
                            cursors={sync.cursors}
                            moveCursor={sync.moveCursor}
                            commentCounts={commentCounts}
                            selection={selection}
                            onSelectionChange={setSelection}
                            onComment={() => setCommentsOpen(true)}
                        />
                    </div>

                    {commentsOpen && (
                        <CommentsPanel
                            key={target?.id ?? 'board'}
                            boardId={board.id}
                            me={me}
                            isOwner={is_owner}
                            comments={comments}
                            members={members}
                            highlightId={highlightId}
                            target={target}
                            elementLabel={elementLabel}
                            onFocusElement={(id) => setSelection([id])}
                            onClose={() => {
                                setCommentsOpen(false);
                                setHighlightId(null);
                            }}
                        />
                    )}
                </div>
            </div>
        </>
    );
}

function SaveIndicator({ status, connection }: { status: SaveStatus; connection: string }) {
    const live = connection === 'connected';
    const text =
        status === 'saving'
            ? 'Saving…'
            : status === 'unsaved'
              ? 'Unsaved changes'
              : status === 'error'
                ? 'Retrying save…'
                : 'All changes saved';

    return (
        <span className="flex items-center gap-2 text-xs text-slate-500">
            <span
                className={`h-2 w-2 rounded-full ${live ? 'bg-emerald-500' : 'bg-amber-400'}`}
                title={live ? 'Live' : `Realtime ${connection}`}
            />
            {text}
            {!live && <span className="text-amber-600">· realtime {connection}</span>}
        </span>
    );
}
