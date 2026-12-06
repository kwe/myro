import { router } from '@inertiajs/react';
import { echo } from '@laravel/echo-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { BoardElement, Elements, User } from '../types';
import { sendJson } from './http';

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

export interface RemoteCursor {
    id: number;
    name: string;
    x: number;
    y: number;
}

interface OpsMessage {
    from: number;
    upserts: BoardElement[];
    deletes: string[];
}

interface CursorMessage {
    from: number;
    name: string;
    x: number;
    y: number;
}

interface ChannelLike {
    whisper(event: string, data: Record<string, unknown>): unknown;
}

const WHISPER_BYTES = 8000;
const SAVE_DELAY = 400;

/**
 * Keeps a board's elements in sync: applies local changes, relays them to collaborators through Reverb whispers,
 * and persists them to the server in debounced batches...
 */
export function useBoardSync(boardId: number, me: User, initial: Elements) {
    const [elements, setElements] = useState<Elements>(initial);
    const [members, setMembers] = useState<User[]>([]);
    const [cursors, setCursors] = useState<Record<number, RemoteCursor>>({});
    const [status, setStatus] = useState<SaveStatus>('saved');

    const elementsRef = useRef(elements);
    const channelRef = useRef<ChannelLike | null>(null);
    const outbox = useRef<Batch>(emptyBatch());
    const pending = useRef<Batch>(emptyBatch());
    const inFlight = useRef<Batch | null>(null);
    const saveTimer = useRef<number | undefined>(undefined);
    const whisperTimer = useRef<number | undefined>(undefined);
    const lastCursor = useRef(0);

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
            channel.whisper('ops', { from: me.id, upserts: batch, deletes: [] });
        }

        if (deletes.size > 0) {
            channel.whisper('ops', { from: me.id, upserts: [], deletes: [...deletes] });
        }
    }, [me.id]);

    /** Sends one batch at a time so an older batch can never land after a newer one... */
    const save = useCallback(async () => {
        saveTimer.current = undefined;

        if (inFlight.current) {
            return;
        }

        const batch = pending.current;

        if (isEmpty(batch)) {
            return;
        }

        pending.current = emptyBatch();
        inFlight.current = batch;
        setStatus('saving');

        try {
            await sendJson('PATCH', `/boards/${boardId}/elements`, toPayload(batch));
            inFlight.current = null;

            if (isEmpty(pending.current)) {
                setStatus('saved');
            } else {
                setStatus('unsaved');
                void save();
            }
        } catch {
            inFlight.current = null;
            requeue(pending.current, batch);
            setStatus('error');
            saveTimer.current = window.setTimeout(() => void save(), 3000);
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
            channelRef.current?.whisper('cursor', { from: me.id, name: me.name, x, y });
        },
        [me.id, me.name],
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
                setCursors((all) => {
                    const next = { ...all };
                    delete next[member.id];
                    return next;
                });
            })
            .listenForWhisper('ops', (message: OpsMessage) => {
                if (message.from !== me.id) {
                    apply(message.upserts, message.deletes);
                }
            })
            .listenForWhisper('cursor', (message: CursorMessage) => {
                setCursors((all) => ({
                    ...all,
                    [message.from]: { id: message.from, name: message.name, x: message.x, y: message.y },
                }));
            })
            .listen('CommentPosted', () => router.reload({ only: ['comments'] }))
            .listen('CommentDeleted', () => router.reload({ only: ['comments'] }));

        return () => {
            channelRef.current = null;
            echo().leave(name);
        };
    }, [boardId, me.id, apply, reconcile]);

    useEffect(() => {
        const flush = () => {
            const batch = inFlight.current ? requeue(cloneBatch(pending.current), inFlight.current) : pending.current;

            if (!isEmpty(batch)) {
                void sendJson('PATCH', `/boards/${boardId}/elements`, toPayload(batch), true).catch(() => {});
                pending.current = emptyBatch();
            }
        };

        window.addEventListener('beforeunload', flush);

        return () => {
            window.removeEventListener('beforeunload', flush);
            flush();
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
