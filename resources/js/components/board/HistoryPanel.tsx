import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import { initials, memberColor } from '../../lib/colors';
import { HttpError, sendJson } from '../../lib/http';
import type { Elements, Snapshot, User } from '../../types';

interface Props {
    boardId: number;
    me: User;
    isOwner: boolean;
    canEdit: boolean;
    currentElements: () => Elements;
    onRestore: (elements: Elements) => void;
    onClose: () => void;
}

export function HistoryPanel({ boardId, me, isOwner, canEdit, currentElements, onRestore, onClose }: Props) {
    const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [confirming, setConfirming] = useState<number | null>(null);
    const [restored, setRestored] = useState<number | null>(null);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);

    /** Append a page of older snapshots, keeping any saved meanwhile and never listing one twice. */
    const loadPage = useCallback(
        async (before?: number) => {
            const query = before ? `?before=${before}` : '';
            const response = await fetch(`/boards/${boardId}/snapshots${query}`, {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });

            if (!response.ok) {
                throw new HttpError(response.status);
            }

            const page = (await response.json()) as { snapshots: Snapshot[]; has_more: boolean };

            setSnapshots((list) => {
                const merged = [...(list ?? []), ...page.snapshots];

                return merged.filter((snapshot, index) => merged.findIndex((s) => s.id === snapshot.id) === index);
            });
            setHasMore(page.has_more);
        },
        [boardId],
    );

    useEffect(() => {
        loadPage().catch(() => setError('Couldn’t load the version history.'));
    }, [loadPage]);

    const loadOlder = async () => {
        const oldest = snapshots?.[snapshots.length - 1];
        setLoadingMore(true);

        try {
            await loadPage(oldest?.id);
        } catch {
            setError('Couldn’t load older versions.');
        } finally {
            setLoadingMore(false);
        }
    };

    const save = async (event: FormEvent) => {
        event.preventDefault();
        setBusy(true);
        setError(null);

        try {
            const response = await sendJson('POST', `/boards/${boardId}/snapshots`, {
                name: name.trim(),
                elements: currentElements(),
            });
            const { snapshot } = (await response.json()) as { snapshot: Snapshot };

            setSnapshots((list) => [snapshot, ...(list ?? [])]);
            setName('');
        } catch (failure) {
            setError(
                failure instanceof HttpError && failure.errors.name
                    ? failure.errors.name[0]
                    : 'Couldn’t save the snapshot.',
            );
        } finally {
            setBusy(false);
        }
    };

    const restore = async (snapshot: Snapshot) => {
        setConfirming(null);
        setError(null);

        try {
            const response = await fetch(`/boards/${boardId}/snapshots/${snapshot.id}`, {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });

            if (!response.ok) {
                throw new HttpError(response.status);
            }

            const { elements } = (await response.json()) as { elements: Elements };
            onRestore(elements);
            setRestored(snapshot.id);
            window.setTimeout(() => setRestored((id) => (id === snapshot.id ? null : id)), 4000);
        } catch {
            setError('Couldn’t restore that snapshot.');
        }
    };

    const remove = async (snapshot: Snapshot) => {
        try {
            await sendJson('DELETE', `/boards/${boardId}/snapshots/${snapshot.id}`, {});
            setSnapshots((list) => (list ?? []).filter((s) => s.id !== snapshot.id));
        } catch {
            setError('Couldn’t delete that snapshot.');
        }
    };

    return (
        <aside
            className="flex h-full w-80 shrink-0 flex-col border-l border-slate-200 bg-white"
            onPointerDown={(event) => event.stopPropagation()}
        >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <div>
                    <h2 className="text-sm font-semibold text-slate-800">Version history</h2>
                    <p className="text-xs text-slate-500">Named snapshots of this board</p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    aria-label="Close version history"
                >
                    ✕
                </button>
            </div>

            {canEdit && (
                <form onSubmit={(event) => void save(event)} className="space-y-2 border-b border-slate-200 p-3">
                    <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        maxLength={120}
                        placeholder="Name this version"
                        aria-label="Snapshot name"
                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-indigo-400"
                    />
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-400">Restoring can be undone with ⌘Z.</p>
                        <button
                            type="submit"
                            disabled={busy || !name.trim()}
                            className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                        >
                            {busy ? 'Saving…' : 'Save snapshot'}
                        </button>
                    </div>
                    {error && <p className="text-xs text-red-600">{error}</p>}
                </form>
            )}
            {!canEdit && error && <p className="px-4 pt-3 text-xs text-red-600">{error}</p>}

            <ol className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
                {snapshots === null && !error && <li className="px-1 text-sm text-slate-400">Loading…</li>}
                {snapshots?.length === 0 && (
                    <li className="px-1 text-sm text-slate-400">
                        No snapshots yet. Save one before a big change so you can come back to it.
                    </li>
                )}
                {snapshots?.map((snapshot) => (
                    <li key={snapshot.id} className="group rounded-lg border border-slate-100 bg-slate-50 p-3">
                        <div className="flex items-start gap-2">
                            <span
                                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                                style={{ background: memberColor(snapshot.user_id) }}
                                title={snapshot.user?.name}
                            >
                                {initials(snapshot.user?.name ?? '?')}
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-slate-800">{snapshot.name}</p>
                                <p className="text-[11px] text-slate-500">
                                    {snapshot.user?.name} · {new Date(snapshot.created_at).toLocaleString()}
                                </p>
                            </div>
                        </div>
                        {canEdit && (
                            <div className="mt-2 flex items-center gap-2">
                                {confirming === snapshot.id ? (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => void restore(snapshot)}
                                            className="rounded-md bg-indigo-600 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                                        >
                                            Replace the board
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setConfirming(null)}
                                            className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-200"
                                        >
                                            Cancel
                                        </button>
                                    </>
                                ) : restored === snapshot.id ? (
                                    <span className="px-1 py-1 text-xs font-medium text-emerald-600">Restored</span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => setConfirming(snapshot.id)}
                                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                                    >
                                        Restore
                                    </button>
                                )}
                                {(snapshot.user_id === me.id || isOwner) && (
                                    <button
                                        type="button"
                                        onClick={() => void remove(snapshot)}
                                        className="ml-auto text-[11px] text-slate-400 opacity-0 group-hover:opacity-100 hover:text-red-600 focus:opacity-100"
                                    >
                                        Delete
                                    </button>
                                )}
                            </div>
                        )}
                    </li>
                ))}
                {hasMore && (
                    <li>
                        <button
                            type="button"
                            onClick={() => void loadOlder()}
                            disabled={loadingMore}
                            className="w-full rounded-lg px-2 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
                        >
                            {loadingMore ? 'Loading…' : 'Load older versions'}
                        </button>
                    </li>
                )}
            </ol>
        </aside>
    );
}
