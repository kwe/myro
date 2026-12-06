import { describe, expect, it } from 'vite-plus/test';

import { connector, shape, toMap } from './elements';
import {
    box,
    canGroup,
    canUngroup,
    group,
    regroupCopies,
    scaled,
    selectedGroup,
    ungroup,
    withGroups,
} from './grouping';
import type { BoardElement, Elements } from '../types';

function apply(elements: Elements, changed: BoardElement[]): Elements {
    return { ...elements, ...toMap(changed) };
}

describe('grouping', () => {
    const a = shape('rect', 0, 0);
    const b = shape('rect', 300, 0);
    const c = shape('rect', 600, 0);
    const ab = connector(a.id, b.id);
    const bc = connector(b.id, c.id);
    const board = toMap([a, b, c, ab, bc]);

    it('groups the selection with the connectors between its shapes', () => {
        const grouped = group(board, [a.id, b.id]);
        const ids = grouped.map((element) => element.id).sort();

        expect(ids).toEqual([a.id, ab.id, b.id].sort());
        expect(new Set(grouped.map((element) => element.groupId)).size).toBe(1);
    });

    it('picks a whole group when one member is picked', () => {
        const after = apply(board, group(board, [a.id, b.id]));

        expect(withGroups(after, [a.id]).sort()).toEqual([a.id, ab.id, b.id].sort());
        expect(withGroups(after, [c.id])).toEqual([c.id]);
        expect(selectedGroup(after, withGroups(after, [b.id]))).toBe(after[a.id].groupId);
        expect(selectedGroup(after, [a.id, b.id])).toBeNull();
    });

    it('needs two elements to group, and something grouped to ungroup', () => {
        expect(group(board, [a.id])).toEqual([]);
        expect(canGroup(board, [a.id, c.id])).toBe(true);
        expect(canUngroup(board, [a.id, c.id])).toBe(false);

        const after = apply(board, group(board, [a.id, b.id]));
        const whole = withGroups(after, [a.id]);

        expect(canGroup(after, whole)).toBe(false);
        expect(canUngroup(after, whole)).toBe(true);
    });

    it('merges existing groups into a new one rather than nesting', () => {
        const first = apply(board, group(board, [a.id, b.id]));
        const merged = apply(first, group(first, [a.id, c.id]));
        const groups = new Set([a, b, c, ab, bc].map((element) => merged[element.id].groupId));

        expect(groups.size).toBe(1);
        expect(groups.has(first[a.id].groupId)).toBe(false);
    });

    it('merges the whole group of a connector it pulls in', () => {
        const d = shape('rect', 900, 0);
        const withD = { ...board, [d.id]: d };
        const mixed = apply(withD, group(withD, [ab.id, d.id]));
        const merged = apply(mixed, group(mixed, [a.id, b.id]));

        expect(merged[d.id].groupId).toBe(merged[a.id].groupId);
        expect(merged[ab.id].groupId).toBe(merged[a.id].groupId);
    });

    it('ungroups every member of the groups the selection touches', () => {
        const after = apply(board, group(board, [a.id, b.id]));
        const loose = ungroup(after, [b.id]);

        expect(loose.map((element) => element.id).sort()).toEqual([a.id, ab.id, b.id].sort());
        expect(loose.every((element) => !('groupId' in element))).toBe(true);
    });

    it('gives duplicated groups their own group id', () => {
        const copies = regroupCopies([
            { ...a, id: 'a2', groupId: 'g' },
            { ...b, id: 'b2', groupId: 'g' },
            { ...c, id: 'c2' },
        ]);

        expect(copies[0].groupId).not.toBe('g');
        expect(copies[0].groupId).toBe(copies[1].groupId);
        expect(copies[2].groupId).toBeUndefined();
    });

    it('scales members with the group box', () => {
        const shapes = [shape('rect', 0, 0, { w: 100, h: 50 }), shape('rect', 200, 100, { w: 100, h: 50 })];
        const from = box(shapes)!;

        expect(from).toEqual({ x: 0, y: 0, w: 300, h: 150 });

        const [first, second] = scaled(shapes, from, { x: 0, y: 0, w: 600, h: 300 });

        expect(first).toMatchObject({ x: 0, y: 0, w: 200, h: 100 });
        expect(second).toMatchObject({ x: 400, y: 200, w: 200, h: 100 });
    });
});
