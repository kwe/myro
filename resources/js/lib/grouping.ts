import type { BoardElement, Elements, ShapeElement } from '../types';
import { isConnector, isShape, newId } from './elements';

export interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** The ids plus every other member of the groups they belong to, so a group is always picked as a whole. */
export function withGroups(elements: Elements, ids: string[]): string[] {
    const groups = new Set(ids.map((id) => elements[id]?.groupId).filter(Boolean));

    if (groups.size === 0) {
        return ids;
    }

    const members = Object.values(elements)
        .filter((element) => element.groupId && groups.has(element.groupId))
        .map((element) => element.id);

    return [...new Set([...ids, ...members])];
}

/** The group the selection is, if it is exactly one whole group. */
export function selectedGroup(elements: Elements, ids: string[]): string | null {
    const groupId = elements[ids[0]]?.groupId;

    if (!groupId || ids.some((id) => elements[id]?.groupId !== groupId)) {
        return null;
    }

    const size = Object.values(elements).filter((element) => element.groupId === groupId).length;

    return size === ids.length ? groupId : null;
}

/**
 * Puts the selection in one new group, along with connectors that join two of its shapes...
 * Groups don't nest: grouping elements that are already grouped merges them into the new group.
 */
export function group(elements: Elements, ids: string[]): BoardElement[] {
    const picked = withGroups(elements, ids).filter((id) => elements[id]);
    const shapes = new Set(picked.filter((id) => isShape(elements[id])));
    const joining = Object.values(elements)
        .filter(isConnector)
        .filter((c) => shapes.has(c.from) && shapes.has(c.to))
        .map((c) => c.id);
    // A joining connector may sit in another group, which then merges in whole rather than losing it.
    const chosen = new Set(withGroups(elements, [...picked, ...joining]));

    if (chosen.size < 2) {
        return [];
    }

    const groupId = newId();

    return [...chosen].map((id) => ({ ...elements[id], groupId }));
}

export function canGroup(elements: Elements, ids: string[]): boolean {
    return ids.length >= 2 && selectedGroup(elements, ids) === null;
}

/** Takes every group the selection touches apart. */
export function ungroup(elements: Elements, ids: string[]): BoardElement[] {
    return withGroups(elements, ids)
        .map((id) => elements[id])
        .filter((element): element is BoardElement => Boolean(element?.groupId))
        .map(({ groupId: _groupId, ...rest }) => rest as BoardElement);
}

export function canUngroup(elements: Elements, ids: string[]): boolean {
    return ids.some((id) => elements[id]?.groupId);
}

/** Gives copies their own groups, so a duplicated group doesn't join the original. */
export function regroupCopies(copies: BoardElement[]): BoardElement[] {
    const fresh = new Map<string, string>();

    return copies.map((copy) => {
        if (!copy.groupId) {
            return copy;
        }

        if (!fresh.has(copy.groupId)) {
            fresh.set(copy.groupId, newId());
        }

        return { ...copy, groupId: fresh.get(copy.groupId) };
    });
}

export function box(shapes: ShapeElement[]): Box | null {
    if (shapes.length === 0) {
        return null;
    }

    const x = Math.min(...shapes.map((s) => s.x));
    const y = Math.min(...shapes.map((s) => s.y));

    return {
        x,
        y,
        w: Math.max(...shapes.map((s) => s.x + s.w)) - x,
        h: Math.max(...shapes.map((s) => s.y + s.h)) - y,
    };
}

/** Stretches each shape from one box to another, keeping where it sits inside the box. */
export function scaled(shapes: ShapeElement[], from: Box, to: Box): ShapeElement[] {
    const sx = to.w / from.w;
    const sy = to.h / from.h;

    return shapes.map((s) => ({
        ...s,
        x: Math.round(to.x + (s.x - from.x) * sx),
        y: Math.round(to.y + (s.y - from.y) * sy),
        w: Math.max(1, Math.round(s.w * sx)),
        h: Math.max(1, Math.round(s.h * sy)),
    }));
}
