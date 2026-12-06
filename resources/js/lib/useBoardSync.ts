import { router } from '@inertiajs/react';
import { echo } from '@laravel/echo-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { BoardElement, Elements, User } from '../types';
import { newId } from './elements';
import { sendJson } from './http';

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

interface ChannelLike {
    whisper(event: string, data: Record<string, unknown>): unknown;
}

const WHISPER_BYTES = 8000;
const SAVE_DELAY = 400;
const MAX_DELETES = 500;
const KEEPALIVE_BYTES = 60_000;

/**
 * Keeps a board's elements in sync: applies local changes, relays them to collaborators through Reverb whispers,
 * and persists them to the server in debounced batches...
 */
export function useBoardSync(boardId: number, me: User, initial: Elements) {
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

    /** Sends one batch at a time so an older batch can never land after a newer one... */
    const save = useCallback(async () => {
        saveTimer.current = undefined;

        if (inFlight.current) {
            return;
        }

        if (isEmpty(pending.current)) {
            return;
        }

        const batch = takeBatch(pending.current);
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
        } catch {
            inFlight.current = null;
            requeue(pending.current, batch);

            if (!disposed.current) {
                setStatus('error');
                saveTimer.current = window.setTimeout(() => void save(), 3000);
            }
        }
    }, [boardId]);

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

    /** Apply a change locally and share it; `persist` false is for in-progress drags that only need to be seen live... */
    const change = useCallback(
        (upserts: BoardElement[], deletes: string[] = [], persist = true) => {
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
        const name = `boards.${boardId}`;
        const channel = echo().join(name);

        channelRef.current = channel;

        channel
            .here((list: User[]) => {
                setMembers(list);
                void reconcile();
            })
            .joining((member: User) => setMembers((list) => [...list.filter((m) => m.id !== member.id), member]))
            .leaving((member: User) => {
                setMembers((list) => list.filter((m) => m.id !== member.id));
                setCursors((all) =>
                    Object.fromEntries(Object.entries(all).filter(([, cursor]) => cursor.id !== member.id)),
                );
            })
            .listenForWhisper('ops', (message: OpsMessage) => {
                if (message.from !== clientId) {
                    apply(message.upserts, message.deletes);
                }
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
            .listen('CommentDeleted', () => router.reload({ only: ['comments'] }));

        return () => {
            channelRef.current = null;
            echo().leave(name);
        };
    }, [boardId, clientId, apply, reconcile]);

    useEffect(() => {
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

            if (!inFlight.current && batch.deletes.size <= MAX_DELETES && fitsKeepalive(body)) {
                void sendJson('PATCH', `/boards/${boardId}/elements`, body, true).catch(() => {});
            } else {
                event.preventDefault();
            }
        };

        window.addEventListener('beforeunload', onBeforeUnload);

        return () => {
            window.removeEventListener('beforeunload', onBeforeUnload);
            window.clearTimeout(saveTimer.current);

            // Navigating within the app keeps the page alive: hand the queue over and keep saving it in order after any request in flight...
            disposed.current = true;
            void saveAll(boardId, pending.current, request.current);
        };
    }, [boardId]);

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
    const batch: Batch = { upserts: pending.upserts, deletes: new Set(deletes.slice(0, MAX_DELETES)) };

    pending.upserts = {};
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
                await sendJson('PATCH', `/boards/${boardId}/elements`, payload, fitsKeepalive(payload));
                attempt = 0;
            } catch {
                requeue(queue, chunk);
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
