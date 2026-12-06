import { describe, expect, it } from 'vite-plus/test';

import { connector, isShape, shape, toMap } from './elements';
import { autoLayout } from './layout';
import type { BoardElement, Elements, ShapeElement } from '../types';

function apply(elements: Elements, moved: BoardElement[]): Elements {
    return { ...elements, ...toMap(moved) };
}

function overlapping(shapes: ShapeElement[]): boolean {
    return shapes.some((a, i) =>
        shapes.slice(i + 1).some((b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y),
    );
}

describe('autoLayout', () => {
    it('puts each step of a chain in its own column, left to right', () => {
        const a = shape('rect', 500, 300);
        const b = shape('rect', 0, 0);
        const c = shape('rect', 250, 250);
        const elements = toMap([a, b, c, connector(a.id, b.id), connector(b.id, c.id)]);
        const after = apply(elements, autoLayout(elements, null, 'right'));
        const [x1, x2, x3] = [a, b, c].map((s) => (after[s.id] as ShapeElement).x);

        expect(x1).toBeLessThan(x2);
        expect(x2).toBeLessThan(x3);
        expect(x1).toBe(0);
    });

    it('stacks branches side by side without overlaps, top to bottom', () => {
        const root = shape('rect', 0, 0);
        const children = [1, 2, 3].map(() => shape('rect', 0, 0));
        const elements = toMap([root, ...children, ...children.map((child) => connector(root.id, child.id))]);
        const after = apply(elements, autoLayout(elements, null, 'down'));
        const placed = Object.values(after).filter(isShape);
        const top = after[root.id] as ShapeElement;

        expect(overlapping(placed)).toBe(false);
        children.forEach((child) => expect((after[child.id] as ShapeElement).y).toBeGreaterThan(top.y + top.h));
    });

    it('survives cycles', () => {
        const a = shape('rect', 0, 0);
        const b = shape('rect', 0, 0);
        const elements = toMap([a, b, connector(a.id, b.id), connector(b.id, a.id)]);
        const after = apply(elements, autoLayout(elements, null, 'right'));

        expect(overlapping(Object.values(after).filter(isShape))).toBe(false);
    });

    it("only moves the selection, and carries a frame's contents with it", () => {
        const frame = shape('frame', 0, 0, { w: 300, h: 200 });
        const inside = shape('rect', 40, 40);
        const other = shape('rect', 0, 400);
        const untouched = shape('rect', 900, 900);
        const elements = toMap([frame, inside, other, untouched, connector(frame.id, other.id)]);
        const moved = autoLayout(elements, [frame.id, other.id], 'right');
        const after = apply(elements, moved);
        const frameAfter = after[frame.id] as ShapeElement;
        const insideAfter = after[inside.id] as ShapeElement;

        expect(moved.map((e) => e.id)).not.toContain(untouched.id);
        expect(insideAfter.x - frameAfter.x).toBe(40);
        expect(insideAfter.y - frameAfter.y).toBe(40);
        expect((after[other.id] as ShapeElement).x).toBeGreaterThanOrEqual(frameAfter.x + frameAfter.w);
    });

    it('lays unconnected shapes out in a grid', () => {
        const notes = [0, 1, 2, 3].map(() => shape('sticky', 0, 0));
        const elements = toMap(notes);
        const after = apply(elements, autoLayout(elements, null, 'right'));

        expect(overlapping(Object.values(after).filter(isShape))).toBe(false);
    });

    it('unpins connector ends so they follow the new layout', () => {
        const a = shape('rect', 0, 0);
        const b = shape('rect', 0, 300);
        const line = connector(a.id, b.id, { fromPort: 'bottom', toPort: 'top' });
        const moved = autoLayout(toMap([a, b, line]), null, 'right');

        expect(moved.find((e) => e.id === line.id)).toMatchObject({ fromPort: null, toPort: null });
    });
});

describe('autoLayout pins', () => {
    it('unpins lines out to unselected shapes but keeps pins inside a moved frame', () => {
        const frame = shape('frame', 0, 0, { w: 500, h: 200 });
        const a = shape('rect', 20, 40);
        const b = shape('rect', 260, 40);
        const other = shape('rect', 0, 400);
        const outside = shape('rect', 900, 900);
        const inner = connector(a.id, b.id, { fromPort: 'right', toPort: 'left' });
        const outward = connector(other.id, outside.id, { fromPort: 'right' });
        const elements = toMap([frame, a, b, other, outside, inner, outward, connector(frame.id, other.id)]);
        const moved = autoLayout(elements, [frame.id, other.id], 'right').map((e) => e.id);

        expect(moved).toContain(outward.id);
        expect(moved).not.toContain(inner.id);
    });
});
