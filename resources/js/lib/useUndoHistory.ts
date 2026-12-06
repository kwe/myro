import { useCallback, useRef, useState } from 'react';

import type { BoardElement, Elements } from '../types';
import { isBoardElement } from './elements';

type ElementStates = Record<string, BoardElement | null>;

interface Step {
    before: ElementStates;
    after: ElementStates;
}

type Change = (upserts: BoardElement[], deletes?: string[], persist?: boolean) => void;

const LIMIT = 200;

/**
 * Per-user undo and redo for a shared board. Each step only reverts the elements this user changed, and skips any
 * element a collaborator has edited since, so undoing never overwrites someone else's work.
 */
export function useUndoHistory(elementsRef: { current: Elements }, change: Change) {
    const stacks = useRef<{ undo: Step[]; redo: Step[] }>({ undo: [], redo: [] });
    const [depth, setDepth] = useState({ undo: 0, redo: 0 });

    const refresh = useCallback(() => {
        setDepth({ undo: stacks.current.undo.length, redo: stacks.current.redo.length });
    }, []);

    const record = useCallback(
        (before: ElementStates, after: ElementStates) => {
            stacks.current.undo.push({ before, after });
            stacks.current.undo.splice(0, stacks.current.undo.length - LIMIT);
            stacks.current.redo = [];
            refresh();
        },
        [refresh],
    );

    /** Apply a change and remember it as one undoable step. */
    const commit = useCallback(
        (upserts: BoardElement[], deletes: string[] = []) => {
            const current = elementsRef.current;
            const before: ElementStates = {};
            const after: ElementStates = {};

            upserts.forEach((element) => {
                before[element.id] = current[element.id] ?? null;
                after[element.id] = element;
            });
            deletes.forEach((id) => {
                before[id] = current[id] ?? null;
                after[id] = null;
            });

            if (Object.keys(after).length === 0) {
                return;
            }

            record(before, after);
            change(upserts, deletes);
        },
        [change, elementsRef, record],
    );

    /**
     * Move each element from `from` to `to`, leaving alone any element that no longer looks like `from`. Returns the
     * part of the step that moved, so skipped elements never come back on a later undo or redo.
     */
    const travel = useCallback(
        (from: ElementStates, to: ElementStates): [ElementStates, ElementStates] | null => {
            const current = elementsRef.current;
            const moved: [ElementStates, ElementStates] = [{}, {}];
            const upserts: BoardElement[] = [];
            const deletes: string[] = [];

            Object.entries(to).forEach(([id, target]) => {
                const origin = from[id] ?? null;

                if (!sameElement(current[id] ?? null, origin) || sameElement(origin, target)) {
                    return;
                }

                moved[0][id] = origin;
                moved[1][id] = target;

                if (target) {
                    upserts.push(target);
                } else {
                    deletes.push(id);
                }
            });

            if (upserts.length === 0 && deletes.length === 0) {
                return null;
            }

            change(upserts, deletes);

            return moved;
        },
        [change, elementsRef],
    );

    const undo = useCallback(() => {
        // Steps a collaborator has fully overwritten have nothing left to undo, so fall through to the one before.
        for (let step = stacks.current.undo.pop(); step; step = stacks.current.undo.pop()) {
            const moved = travel(step.after, step.before);

            if (moved) {
                stacks.current.redo.push({ after: moved[0], before: moved[1] });
                break;
            }
        }

        refresh();
    }, [refresh, travel]);

    const redo = useCallback(() => {
        for (let step = stacks.current.redo.pop(); step; step = stacks.current.redo.pop()) {
            const moved = travel(step.before, step.after);

            if (moved) {
                stacks.current.undo.push({ before: moved[0], after: moved[1] });
                break;
            }
        }

        refresh();
    }, [refresh, travel]);

    /** Make the board match `target` (a snapshot) as one undoable step. */
    const restore = useCallback(
        (target: Elements) => {
            const current = elementsRef.current;
            const upserts = Object.values(target)
                .filter(isBoardElement)
                .filter((element) => !sameElement(current[element.id] ?? null, element));
            const deletes = Object.keys(current).filter((id) => !(id in target));

            commit(upserts, deletes);
        },
        [commit, elementsRef],
    );

    return { record, commit, undo, redo, restore, canUndo: depth.undo > 0, canRedo: depth.redo > 0 };
}

export type UndoHistory = ReturnType<typeof useUndoHistory>;

/** The server trims `text` and `label`, so a copy reloaded from it still counts as the same element. */
export function sameElement(a: BoardElement | null, b: BoardElement | null): boolean {
    if (a === b) {
        return true;
    }

    if (!a || !b) {
        return false;
    }

    const left = a as unknown as Record<string, unknown>;
    const right = b as unknown as Record<string, unknown>;
    const keys = Object.keys(left);

    return (
        keys.length === Object.keys(right).length &&
        keys.every((key) => comparable(left[key]) === comparable(right[key]))
    );
}

function comparable(value: unknown): unknown {
    return typeof value === 'string' ? value.trim() : value;
}
