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
    const outbox = useRef<{ upserts: Elements; deletes: Set<string> }>({ upserts: {}, deletes: new Set() });
    const pending = useRef<{ upserts: Elements; deletes: Set<string> }>({ upserts: {}, deletes: new Set() });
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
        outbox.current = { upserts: {}, deletes: new Set() };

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

    const save = useCallback(async () => {
        saveTimer.current = undefined;

        const { upserts, deletes } = pending.current;

        if (Object.keys(upserts).length === 0 && deletes.size === 0) {
            return;
        }

        pending.current = { upserts: {}, deletes: new Set() };
        setStatus('saving');

        try {
            await sendJson('PATCH', `/boards/${boardId}/elements`, { upserts, deletes: [...deletes] });
            setStatus(saveTimer.current ? 'unsaved' : 'saved');
        } catch {
            Object.assign(pending.current.upserts, { ...upserts, ...pending.current.upserts });
            deletes.forEach((id) => pending.current.deletes.add(id));
            setStatus('error');
            saveTimer.current = window.setTimeout(() => void save(), 3000);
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
            .here((list: User[]) => setMembers(list))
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
    }, [boardId, me.id, apply]);

    useEffect(() => {
        const flush = () => {
            const { upserts, deletes } = pending.current;

            if (Object.keys(upserts).length > 0 || deletes.size > 0) {
                void sendJson('PATCH', `/boards/${boardId}/elements`, { upserts, deletes: [...deletes] }, true).catch(
                    () => {},
                );
                pending.current = { upserts: {}, deletes: new Set() };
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
