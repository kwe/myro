import { router } from '@inertiajs/react';
import { echo } from '@laravel/echo-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { BoardElement, Elements, Member, Role, User } from '../types';
import { isBoardElement, newId } from './elements';
import { HttpError, sendJson } from './http';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

export interface RemoteCursor {
    id: number;
    client: string;
    name: string;
    x: number;
    y: number;
}

interface OpsMessage {
    from: string;
    upserts: BoardElement[];
    deletes: string[];
}

interface CursorMessage {
    from: string;
    user: number;
    name: string;
    x: number;
    y: number;
}

interface WhisperMeta {
    user_id?: string;
}

interface MembershipChanged {
    user_id: number;
    role: Role | null;
}

interface PresenceMember extends User {
    role?: Role;
}

interface ChannelLike {
    whisper(event: string, data: Record<string, unknown>): unknown;
}

const WHISPER_BYTES = 8000;
const SAVE_DELAY = 400;
const MAX_DELETES = 500;
const MAX_UPSERTS = 2000;
const KEEPALIVE_BYTES = 60_000;

/**
 * Keeps a board's elements in sync: applies local changes, relays them to collaborators through Reverb whispers,
 * and persists them to the server in debounced batches...
 */
export function useBoardSync(
    boardId: number,
    me: User,
    initial: Elements,
    access: { canEdit: boolean; members: Member[]; channel: string },
) {
    const [elements, setElements] = useState<Elements>(initial);
    const [members, setMembers] = useState<User[]>([]);
    const [cursors, setCursors] = useState<Record<string, RemoteCursor>>({});
    const [status, setStatus] = useState<SaveStatus>('saved');

    const elementsRef = useRef(elements);
    const channelRef = useRef<ChannelLike | null>(null);
    const outbox = useRef<Batch>(emptyBatch());
    const pending = useRef<Batch>(emptyBatch());
    const inFlight = useRef<Batch | null>(null);
    const request = useRef<Promise<void> | null>(null);
    const disposed = useRef(false);
    const saveTimer = useRef<number | undefined>(undefined);
    const whisperTimer = useRef<number | undefined>(undefined);
    const lastCursor = useRef(0);
    const clientId = useRef(newId()).current;
    const canEdit = useRef(access.canEdit);
    const roles = useRef<Record<string, Role>>({});
    const rolesStale = useRef(false);

    canEdit.current = access.canEdit;

    // The page's members come fresh from the database, so they win over what presence remembers from when someone joined...
    useEffect(() => {
        roles.current = Object.fromEntries(access.members.map((member) => [String(member.id), member.role]));
    }, [access.members]);

    const apply = useCallback((upserts: BoardElement[], deletes: string[]) => {
        const next = { ...elementsRef.current };

        upserts.forEach((element) => {
            next[element.id] = element;
        });
        deletes.forEach((id) => {
            delete next[id];
        });

        elementsRef.current = next;
        setElements(next);
    }, []);

    const flushWhispers = useCallback(() => {
        whisperTimer.current = undefined;

        const { upserts, deletes } = outbox.current;
        outbox.current = emptyBatch();

        const channel = channelRef.current;

        if (!channel) {
            return;
        }

        for (const batch of batches(Object.values(upserts))) {
            channel.whisper('ops', { from: clientId, upserts: batch, deletes: [] });
        }

        if (deletes.size > 0) {
            channel.whisper('ops', { from: clientId, upserts: [], deletes: [...deletes] });
        }
    }, [clientId]);

    /** Replace local state with the server's copy, keeping our own edits that haven't been saved yet... */
    const reconcile = useCallback(async () => {
        try {
            const response = await fetch(`/boards/${boardId}/elements`, {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            });

            if (!response.ok) {
                return;
            }

            const { elements: server } = (await response.json()) as { elements: Elements };
            const next = { ...server };

            for (const batch of [inFlight.current, pending.current, outbox.current]) {
                if (!batch) {
                    continue;
                }

                Object.values(batch.upserts).forEach((element) => {
                    next[element.id] = element;
                });
                batch.deletes.forEach((id) => {
                    delete next[id];
                });
            }

            elementsRef.current = next;
            setElements(next);
        } catch {
            // Offline: live whispers and the next reconnect will catch us up...
        }
    }, [boardId]);

    /** Sends one batch at a time so an older batch can never land after a newer one... */
    const save = useCallback(async () => {
        saveTimer.current = undefined;

        if (inFlight.current) {
            return;
        }

        if (isEmpty(pending.current)) {
            return;
        }

        const queue = pending.current;
        const batch = takeBatch(queue);
        inFlight.current = batch;
        setStatus('saving');

        const sent = sendJson('PATCH', `/boards/${boardId}/elements`, toPayload(batch));
        request.current = sent.then(
            () => undefined,
            () => undefined,
        );

        try {
            await sent;
            inFlight.current = null;

            if (disposed.current) {
                return;
            }

            if (isEmpty(pending.current)) {
                setStatus('saved');
            } else {
                setStatus('unsaved');
                void save();
            }
        } catch (error) {
            inFlight.current = null;
            const rejected = dropRejected(batch, error);
            requeue(queue, batch);

            if (disposed.current) {
                return;
            }

            if (rejected) {
                // Show the server's copy of what it refused, then carry on with everything else...
                setStatus(isEmpty(queue) ? 'saved' : 'unsaved');
                void reconcile();
                void save();
            } else {
                setStatus('error');

                if (!(error instanceof HttpError) || error.retryable) {
                    saveTimer.current = window.setTimeout(() => void save(), 3000);
                }
            }
        }
    }, [boardId, reconcile]);

    /** Apply a change locally and share it; `persist` false is for in-progress drags that only need to be seen live... */
    const change = useCallback(
        (upserts: BoardElement[], deletes: string[] = [], persist = true) => {
            if (!canEdit.current) {
                return;
            }

            apply(upserts, deletes);

            upserts.forEach((element) => {
                outbox.current.upserts[element.id] = element;
                outbox.current.deletes.delete(element.id);
            });
            deletes.forEach((id) => {
                delete outbox.current.upserts[id];
                outbox.current.deletes.add(id);
            });

            if (whisperTimer.current === undefined) {
                whisperTimer.current = window.setTimeout(flushWhispers, 40);
            }

            if (!persist) {
                return;
            }

            upserts.forEach((element) => {
                pending.current.upserts[element.id] = element;
                pending.current.deletes.delete(element.id);
            });
            deletes.forEach((id) => {
                delete pending.current.upserts[id];
                pending.current.deletes.add(id);
            });

            setStatus('unsaved');
            window.clearTimeout(saveTimer.current);
            saveTimer.current = window.setTimeout(() => void save(), SAVE_DELAY);
        },
        [apply, flushWhispers, save],
    );

    const moveCursor = useCallback(
        (x: number, y: number) => {
            const now = performance.now();

            if (now - lastCursor.current < 50) {
                return;
            }

            lastCursor.current = now;
            channelRef.current?.whisper('cursor', { from: clientId, user: me.id, name: me.name, x, y });
        },
        [clientId, me.id, me.name],
    );

    useEffect(() => {
        const name = access.channel;
        const channel = echo().join(name);
        let subscriptions = 0;

        channelRef.current = channel;

        channel
            .here((list: PresenceMember[]) => {
                setMembers(list);

                const unknown = list.some((member) => !(String(member.id) in roles.current));

                if (subscriptions++ === 0 && !unknown) {
                    void reconcile();
                    return;
                }

                // Reconnected, or someone joined before this page loaded: roles may have changed, so ignore edits until the server says who may make them...
                rolesStale.current = true;
                router.reload({
                    only: ['members', 'role', 'channel'],
                    onFinish: () => {
                        rolesStale.current = false;
                        void reconcile();
                    },
                });
            })
            .error(() => {
                // Refused, most likely because the board moved channel while we were away: find out where it went, or that we were removed...
                void fetch(`/boards/${boardId}/elements`, {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                }).then((response) => {
                    if (response.status === 404) {
                        router.visit('/boards');
                    } else if (response.ok) {
                        router.reload({ only: ['members', 'role', 'channel'] });
                    }
                });
            })
            .joining((member: PresenceMember) => {
                if (member.role) {
                    roles.current[String(member.id)] = member.role;
                }
                setMembers((list) => [...list.filter((m) => m.id !== member.id), member]);
            })
            .leaving((member: User) => {
                setMembers((list) => list.filter((m) => m.id !== member.id));
                setCursors((all) =>
                    Object.fromEntries(Object.entries(all).filter(([, cursor]) => cursor.id !== member.id)),
                );
            })
            .listenForWhisper('ops', (message: OpsMessage, meta?: WhisperMeta) => {
                // Reverb stamps each whisper with the sender's signed presence id, so edits from anyone but an editor are dropped...
                if (
                    message.from !== clientId &&
                    !rolesStale.current &&
                    roles.current[meta?.user_id ?? ''] === 'editor'
                ) {
                    apply(
                        (message.upserts ?? []).filter(isBoardElement),
                        (message.deletes ?? []).filter((id) => typeof id === 'string'),
                    );
                }
            })
            .listenForWhisper('cursor-leave', (message: { from: string }) => {
                setCursors(({ [message.from]: _gone, ...rest }) => rest);
            })
            .listenForWhisper('cursor', (message: CursorMessage) => {
                if (message.from === clientId) {
                    return;
                }

                setCursors((all) => ({
                    ...all,
                    [message.from]: {
                        id: message.user,
                        client: message.from,
                        name: message.name,
                        x: message.x,
                        y: message.y,
                    },
                }));
            })
            .listen('CommentPosted', () => router.reload({ only: ['comments'] }))
            .listen('CommentDeleted', () => router.reload({ only: ['comments'] }))
            .listen('CommentUpdated', () => router.reload({ only: ['comments'] }))
            .listen('MembershipChanged', (event: MembershipChanged) => {
                if (event.role) {
                    roles.current[String(event.user_id)] = event.role;
                } else {
                    delete roles.current[String(event.user_id)];
                }

                if (event.user_id !== me.id) {
                    router.reload({ only: ['members', 'channel'] });
                } else if (event.role) {
                    router.reload();
                } else {
                    router.visit('/boards');
                }
            });

        // Presence only reports a user leaving once their last tab has gone, so each tab clears its own cursor...
        const clearCursor = () => channel.whisper('cursor-leave', { from: clientId });
        window.addEventListener('pagehide', clearCursor);

        return () => {
            window.removeEventListener('pagehide', clearCursor);
            clearCursor();
            channelRef.current = null;
            echo().leave(name);
        };
    }, [access.channel, boardId, clientId, me.id, apply, reconcile]);

    useEffect(() => {
        disposed.current = false;

        const stashed = unstash(boardId);

        if (stashed && canEdit.current) {
            change(Object.values(stashed.upserts), [...stashed.deletes]);
        }

        const unsaved = () => {
            const batch = cloneBatch(pending.current);

            return inFlight.current ? requeue(batch, inFlight.current) : batch;
        };

        // A closing tab can only send one small keepalive request, and it must not race a save already in flight, so warn otherwise...
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            const batch = unsaved();

            if (isEmpty(batch)) {
                return;
            }

            const body = toPayload(batch);

            const ordered = !inFlight.current && backgroundSaves === 0;

            if (ordered && batch.deletes.size <= MAX_DELETES && fitsKeepalive(body)) {
                void sendJson('PATCH', `/boards/${boardId}/elements`, body, true).catch(() => {});
            } else {
                event.preventDefault();
            }
        };

        // Mobile browsers rarely fire beforeunload, so save straight away whenever the page is hidden...
        const onHidden = () => {
            if (document.visibilityState === 'hidden' && !isEmpty(pending.current)) {
                window.clearTimeout(saveTimer.current);
                void save();
            }
        };

        window.addEventListener('beforeunload', onBeforeUnload);
        document.addEventListener('visibilitychange', onHidden);

        return () => {
            window.removeEventListener('beforeunload', onBeforeUnload);
            document.removeEventListener('visibilitychange', onHidden);
            window.clearTimeout(saveTimer.current);

            // Navigating within the app keeps the page alive: hand the queue over and keep saving it in order after any request in flight...
            disposed.current = true;
            void saveAll(boardId, pending.current, request.current);
            pending.current = emptyBatch();
        };
    }, [boardId, change, save]);

    return { elements, elementsRef, change, members, cursors, moveCursor, status };
}

interface Batch {
    upserts: Elements;
    deletes: Set<string>;
}

function emptyBatch(): Batch {
    return { upserts: {}, deletes: new Set() };
}

function cloneBatch(batch: Batch): Batch {
    return { upserts: { ...batch.upserts }, deletes: new Set(batch.deletes) };
}

function isEmpty(batch: Batch): boolean {
    return Object.keys(batch.upserts).length === 0 && batch.deletes.size === 0;
}

function toPayload(batch: Batch) {
    return { upserts: batch.upserts, deletes: [...batch.deletes] };
}

/** Moves everything out of `pending` into a new batch, leaving behind any deletes over the server's per-request limit... */
function takeBatch(pending: Batch): Batch {
    const deletes = [...pending.deletes];
    const upserts = Object.entries(pending.upserts);
    const batch: Batch = {
        upserts: Object.fromEntries(upserts.slice(0, MAX_UPSERTS)),
        deletes: new Set(deletes.slice(0, MAX_DELETES)),
    };

    pending.upserts = Object.fromEntries(upserts.slice(MAX_UPSERTS));
    pending.deletes = new Set(deletes.slice(MAX_DELETES));

    return batch;
}

let backgroundSaves = 0;

function guardUnload(event: BeforeUnloadEvent) {
    event.preventDefault();
}

/** Flush a board's changes after its editor has gone, keeping the tab from closing until every chunk is stored... */
async function saveAll(boardId: number, queue: Batch, inFlight: Promise<void> | null): Promise<void> {
    if (backgroundSaves++ === 0) {
        window.addEventListener('beforeunload', guardUnload);
    }

    try {
        // A failed in-flight request puts its batch back into `queue`, so wait for it before sending anything newer.
        await inFlight;

        for (let attempt = 0; !isEmpty(queue);) {
            const chunk = takeBatch(queue);
            const payload = toPayload(chunk);

            try {
                await sendJson(
                    'PATCH',
                    `/boards/${boardId}/elements`,
                    payload,
                    attempt === 0 && fitsKeepalive(payload),
                );
                attempt = 0;
            } catch (error) {
                const rejected = dropRejected(chunk, error);
                requeue(queue, chunk);

                if (rejected) {
                    continue;
                }

                if (error instanceof HttpError && !error.retryable) {
                    // Signed out or gone: keep the edits for the next time this board is opened rather than lose them...
                    stash(boardId, queue);
                    return;
                }

                attempt++;
                await new Promise((resolve) => setTimeout(resolve, Math.min(1000 * attempt, 10_000)));
            }
        }
    } finally {
        if (--backgroundSaves === 0) {
            window.removeEventListener('beforeunload', guardUnload);
        }
    }
}

/** Remove the elements a 422 named from `batch`, or everything if it named none we sent; false for any other error... */
function dropRejected(batch: Batch, error: unknown): boolean {
    if (!(error instanceof HttpError) || error.status !== 422) {
        return false;
    }

    const ids = Object.keys(error.errors)
        .filter((key) => key.startsWith('upserts.'))
        .map((key) => key.slice('upserts.'.length))
        .filter((id) => id in batch.upserts);

    if (ids.length === 0) {
        batch.upserts = {};
        batch.deletes.clear();
    } else {
        ids.forEach((id) => delete batch.upserts[id]);
    }

    return true;
}

const stashKey = (boardId: number) => `myro:unsaved:${boardId}`;

function stash(boardId: number, batch: Batch): void {
    try {
        sessionStorage.setItem(stashKey(boardId), JSON.stringify(toPayload(batch)));
    } catch {
        // Storage full or disabled: nothing more we can do here...
    }
}

function unstash(boardId: number): Batch | null {
    try {
        const raw = sessionStorage.getItem(stashKey(boardId));
        sessionStorage.removeItem(stashKey(boardId));

        if (!raw) {
            return null;
        }

        const { upserts, deletes } = JSON.parse(raw) as { upserts: Elements; deletes: string[] };

        return {
            upserts: Object.fromEntries(Object.entries(upserts).filter(([, element]) => isBoardElement(element))),
            deletes: new Set(deletes),
        };
    } catch {
        return null;
    }
}

function fitsKeepalive(payload: unknown): boolean {
    return new TextEncoder().encode(JSON.stringify(payload)).length < KEEPALIVE_BYTES;
}

/** Put an older batch's operations back into `target`, skipping any element `target` already has a newer change for... */
function requeue(target: Batch, older: Batch): Batch {
    const superseded = (id: string) => id in target.upserts || target.deletes.has(id);

    Object.values(older.upserts).forEach((element) => {
        if (!superseded(element.id)) {
            target.upserts[element.id] = element;
        }
    });
    older.deletes.forEach((id) => {
        if (!superseded(id)) {
            target.deletes.add(id);
        }
    });

    return target;
}

function* batches(list: BoardElement[]): Generator<BoardElement[]> {
    let batch: BoardElement[] = [];
    let size = 0;

    for (const element of list) {
        const bytes = JSON.stringify(element).length;

        if (batch.length > 0 && size + bytes > WHISPER_BYTES) {
            yield batch;
            batch = [];
            size = 0;
        }

        batch.push(element);
        size += bytes;
    }

    if (batch.length > 0) {
        yield batch;
    }
}
