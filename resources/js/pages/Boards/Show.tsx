import { Head, Link, router, usePage } from '@inertiajs/react';
import { useConnectionStatus } from '@laravel/echo-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { CommentsPanel } from '../../components/board/CommentsPanel';
import { Editor } from '../../components/board/Editor';
import { FollowBanner, PresenterControls } from '../../components/board/Following';
import { HistoryPanel } from '../../components/board/HistoryPanel';
import { ROLE_LABELS, ShareDialog } from '../../components/board/ShareDialog';
import { SlideOver } from '../../components/board/SlideOver';
import { icons } from '../../components/board/icons';
import { Logo } from '../../components/Logo';
import { NotificationBell } from '../../components/NotificationBell';
import { initials, memberColor } from '../../lib/colors';
import { useBoardSync, type SaveStatus } from '../../lib/useBoardSync';
import { useFollow, type SlideInfo } from '../../lib/useFollow';
import { slides } from '../../lib/viewing';
import { useUndoHistory } from '../../lib/useUndoHistory';
import type { Board, Comment, Member, Role, SharedProps, Sharing, User } from '../../types';

interface Props {
    board: Board;
    comments: Comment[];
    role: Role;
    is_owner: boolean;
    members: Member[];
    sharing: Sharing | null;
    channel: string;
}

export default function Show({ board, comments, role, is_owner, members, sharing, channel }: Props) {
    const { auth } = usePage<SharedProps>().props;
    const me = auth.user as User;
    const canEdit = role === 'editor';
    const sync = useBoardSync(board.id, me, board.elements ?? {}, { canEdit, members, channel });
    const history = useUndoHistory(sync.elementsRef, sync.change);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [selection, setSelection] = useState<string[]>([]);
    const [highlightId, setHighlightId] = useState<number | null>(() => {
        const id = Number(new URLSearchParams(window.location.search).get('comment'));
        return Number.isFinite(id) && id > 0 ? id : null;
    });
    const [commentsOpen, setCommentsOpen] = useState(comments.length > 0 || highlightId !== null);
    const [name, setName] = useState(board.name);
    const [shareOpen, setShareOpen] = useState(false);
    const connection = useConnectionStatus();
    const follow = useFollow(channel, me, sync.members, (id) =>
        members.some((member) => member.id === id && member.role === 'editor'),
    );
    const [slideIndex, setSlideIndex] = useState<number | null>(null);
    const fullscreen = useRef(false);

    const deck = useMemo(() => slides(sync.elements), [sync.elements]);
    const presenting = slideIndex !== null && deck.length > 0;
    const current = presenting ? deck[Math.min(slideIndex, deck.length - 1)] : null;
    const slide = current
        ? { index: deck.indexOf(current), total: deck.length, title: current.title, rect: current.rect }
        : null;

    const { present } = follow;
    const slideKey = slide ? JSON.stringify(slide) : null;

    useEffect(() => {
        present(slideKey === null ? null : (JSON.parse(slideKey) as SlideInfo));
    }, [present, slideKey]);

    const startPresenting = () => {
        setSelection([]);
        setSlideIndex(0);
        document.documentElement
            .requestFullscreen?.()
            .then(() => {
                fullscreen.current = true;
            })
            .catch(() => {});
    };

    const stopPresenting = useCallback(() => {
        setSlideIndex(null);

        if (fullscreen.current && document.fullscreenElement) {
            void document.exitFullscreen().catch(() => {});
        }

        fullscreen.current = false;
    }, []);

    const step = useCallback(
        (by: number) => setSlideIndex((index) => Math.max(0, Math.min(deck.length - 1, (index ?? 0) + by))),
        [deck.length],
    );

    useEffect(() => {
        if (!presenting) {
            return;
        }

        const onKeyDown = (event: KeyboardEvent) => {
            if ((event.target as HTMLElement).closest('input, textarea, select, [contenteditable], [role=dialog]')) {
                return;
            }

            const keys: Record<string, () => void> = {
                ArrowRight: () => step(1),
                ArrowDown: () => step(1),
                PageDown: () => step(1),
                ' ': () => step(1),
                ArrowLeft: () => step(-1),
                ArrowUp: () => step(-1),
                PageUp: () => step(-1),
                Home: () => setSlideIndex(0),
                End: () => setSlideIndex(deck.length - 1),
                Escape: stopPresenting,
            };

            if (keys[event.key]) {
                event.preventDefault();
                keys[event.key]();
            }
        };

        // Leaving full screen with the browser's own Esc doesn't reach the page as a keypress.
        const onFullscreenChange = () => {
            if (!document.fullscreenElement && fullscreen.current) {
                stopPresenting();
            }
        };

        window.addEventListener('keydown', onKeyDown);
        document.addEventListener('fullscreenchange', onFullscreenChange);

        return () => {
            window.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('fullscreenchange', onFullscreenChange);
        };
    }, [presenting, step, stopPresenting, deck.length]);

    const view = current
        ? { rect: current.rect, padding: 48, duration: 450 }
        : follow.leader?.rect
          ? { rect: follow.leader.rect, padding: 0, duration: follow.leader.slide ? 450 : 120 }
          : null;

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
        if (canEdit && name.trim() && name !== board.name) {
            router.patch(
                `/boards/${board.id}`,
                { name },
                { preserveState: true, preserveScroll: true, only: ['board'] },
            );
        }
    };

    const others = sync.members.filter((m) => m.id !== me.id);
    const watchers = new Set(follow.followers.map((f) => f.user)).size;

    return (
        <>
            <Head title={board.name} />

            <div className="flex h-screen flex-col bg-white text-slate-800">
                <header
                    className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 px-4"
                    style={presenting ? { display: 'none' } : undefined}
                >
                    <Link href="/boards" className="text-slate-800">
                        <Logo />
                    </Link>
                    <span className="text-slate-300">/</span>
                    <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        readOnly={!canEdit}
                        onBlur={rename}
                        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                        className="w-64 rounded px-2 py-1 font-medium outline-none hover:bg-slate-100 focus:bg-slate-100"
                        aria-label="Board name"
                    />
                    {canEdit ? (
                        <SaveIndicator status={sync.status} connection={connection} />
                    ) : (
                        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
                            {role === 'commenter' ? 'Comment only' : 'View only'}
                        </span>
                    )}

                    <div className="ml-auto flex items-center gap-3">
                        {watchers > 0 && (
                            <span
                                className="flex items-center gap-1 text-xs text-slate-500"
                                title={`${watchers} following your view`}
                            >
                                {icons.eye}
                                {watchers}
                            </span>
                        )}
                        <div className="flex -space-x-2">
                            <span
                                title={`${me.name} (you)`}
                                className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white"
                                style={{ background: memberColor(me.id) }}
                            >
                                {initials(me.name)}
                            </span>
                            {others.map((member) => {
                                const followed = follow.leader?.user.id === member.id;

                                return (
                                    <button
                                        key={member.id}
                                        type="button"
                                        title={followed ? `Stop following ${member.name}` : `Follow ${member.name}`}
                                        aria-label={
                                            followed ? `Stop following ${member.name}` : `Follow ${member.name}`
                                        }
                                        aria-pressed={followed}
                                        onClick={() => (followed ? follow.unfollow() : follow.follow(member))}
                                        className={`relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 border-white text-xs font-semibold text-white hover:z-10 hover:scale-110 ${followed ? 'z-10 ring-2 ring-offset-1' : ''}`}
                                        style={{
                                            background: memberColor(member.id),
                                            ['--tw-ring-color' as string]: memberColor(member.id),
                                        }}
                                    >
                                        {initials(member.name)}
                                    </button>
                                );
                            })}
                        </div>
                        <button
                            type="button"
                            onClick={() => setHistoryOpen((open) => !open)}
                            title="Version history"
                            aria-label="Version history"
                            className={`rounded-lg p-1.5 ${historyOpen ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-slate-100'}`}
                        >
                            {icons.history}
                        </button>
                        <button
                            type="button"
                            onClick={startPresenting}
                            disabled={deck.length === 0 || !canEdit}
                            title={
                                canEdit
                                    ? 'Present frames one by one; everyone on the board follows along'
                                    : 'Only editors can present'
                            }
                            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm hover:bg-slate-100 disabled:opacity-40"
                        >
                            {icons.present}
                            Present
                        </button>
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
                            onClick={() => setShareOpen(true)}
                            title={is_owner ? undefined : `You ${ROLE_LABELS[role].toLowerCase()}`}
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
                        >
                            {is_owner ? 'Share' : 'Members'}
                        </button>
                    </div>
                </header>

                <div className="flex min-h-0 flex-1">
                    <div className="relative min-w-0 flex-1">
                        <Editor
                            key={role}
                            boardId={board.id}
                            boardName={name}
                            elements={sync.elements}
                            elementsRef={sync.elementsRef}
                            change={sync.change}
                            history={history}
                            cursors={sync.cursors}
                            moveCursor={sync.moveCursor}
                            commentCounts={commentCounts}
                            selection={selection}
                            onSelectionChange={setSelection}
                            onComment={() => setCommentsOpen(true)}
                            readOnly={!canEdit}
                            view={view}
                            onViewChange={follow.publishView}
                            onNavigate={follow.leader ? follow.unfollow : undefined}
                            presenting={presenting}
                            spotlight={slide?.rect ?? follow.leader?.slide?.rect ?? null}
                        />

                        {slide ? (
                            <PresenterControls
                                slide={slide}
                                watching={watchers}
                                onPrevious={() => step(-1)}
                                onNext={() => step(1)}
                                onExit={stopPresenting}
                            />
                        ) : (
                            <FollowBanner
                                leader={follow.leader}
                                presenter={follow.presenter}
                                onStop={follow.unfollow}
                                onJoin={() =>
                                    follow.presenter && follow.follow(follow.presenter.user, follow.presenter.client)
                                }
                            />
                        )}
                    </div>

                    <SlideOver open={commentsOpen && !presenting}>
                        <CommentsPanel
                            key={target?.id ?? 'board'}
                            boardId={board.id}
                            me={me}
                            isOwner={is_owner}
                            canComment={role !== 'viewer'}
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
                    </SlideOver>

                    <SlideOver open={historyOpen && !presenting} unmountWhenClosed>
                        <HistoryPanel
                            boardId={board.id}
                            me={me}
                            isOwner={is_owner}
                            canEdit={canEdit}
                            currentElements={() => sync.elementsRef.current}
                            onRestore={(elements) => {
                                setSelection([]);
                                history.restore(elements);
                            }}
                            onClose={() => setHistoryOpen(false)}
                        />
                    </SlideOver>
                </div>
            </div>

            {shareOpen && (
                <ShareDialog
                    boardId={board.id}
                    me={me}
                    members={members}
                    sharing={sharing}
                    onClose={() => setShareOpen(false)}
                />
            )}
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
