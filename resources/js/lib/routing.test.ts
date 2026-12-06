import { describe, expect, it } from 'vite-plus/test';

import { connector, isBoardElement, shape, toMap } from './elements';
import { connectorPath } from './geometry';
import { labelPoint, nearestPort, obstaclesBetween, routeOrthogonal, type Point, type Rect } from './routing';

const box = (x: number, y: number, w = 100, h = 60): Rect => ({ x, y, w, h });

function crosses(points: Point[], rect: Rect): boolean {
    return points.slice(1).some((b, i) => {
        const a = points[i];
        const left = Math.min(a.x, b.x);
        const right = Math.max(a.x, b.x);
        const top = Math.min(a.y, b.y);
        const bottom = Math.max(a.y, b.y);

        return left < rect.x + rect.w && right > rect.x && top < rect.y + rect.h && bottom > rect.y;
    });
}

function orthogonal(points: Point[]): boolean {
    return points.slice(1).every((b, i) => b.x === points[i].x || b.y === points[i].y);
}

describe('routeOrthogonal', () => {
    it('draws a straight line between shapes that face each other', () => {
        const points = routeOrthogonal(box(0, 0), box(300, 0), []);

        expect(points).toEqual([
            { x: 100, y: 30 },
            { x: 300, y: 30 },
        ]);
    });

    it('steers around a shape in the way', () => {
        const blocker = box(150, -20, 100, 100);
        const points = routeOrthogonal(box(0, 0), box(400, 0), [blocker])!;

        expect(points).not.toBeNull();
        expect(orthogonal(points)).toBe(true);
        expect(crosses(points, blocker)).toBe(false);
        expect(points.length).toBeGreaterThan(2);
    });

    it('leaves and enters through pinned ports', () => {
        const points = routeOrthogonal(box(0, 0), box(300, 200), [], 'bottom', 'top')!;

        expect(points[0]).toEqual({ x: 50, y: 60 });
        expect(points[1].x).toBe(50);
        expect(points[points.length - 1]).toEqual({ x: 350, y: 200 });
        expect(points[points.length - 2].x).toBe(350);
        expect(orthogonal(points)).toBe(true);
    });

    it('wraps around its own shapes when a port faces away', () => {
        const from = box(0, 0);
        const to = box(300, 0);
        const points = routeOrthogonal(from, to, [], 'left', 'right')!;

        expect(orthogonal(points)).toBe(true);
        expect(crosses(points.slice(1, -1), from)).toBe(false);
        expect(crosses(points.slice(1, -1), to)).toBe(false);
    });

    it('gives up on overlapping shapes', () => {
        expect(routeOrthogonal(box(0, 0), box(50, 20), [])).toBeNull();
    });
});

describe('nearestPort', () => {
    it('snaps to a side only when the pointer is close to it', () => {
        expect(nearestPort(box(0, 0), { x: 105, y: 28 }, 24)).toBe('right');
        expect(nearestPort(box(0, 0), { x: 50, y: 30 }, 24)).toBeNull();
    });
});

describe('connectorPath', () => {
    it('routes smart connectors around other shapes on the board', () => {
        const a = shape('rect', 0, 0, { w: 100, h: 60 });
        const b = shape('rect', 400, 0, { w: 100, h: 60 });
        const wall = shape('rect', 180, -40, { w: 100, h: 140 });
        const line = connector(a.id, b.id, { routing: 'smart' });
        const elements = toMap([a, b, wall, line]);

        expect(obstaclesBetween(a, b, [a, b, wall])).toEqual([wall]);
        expect(connectorPath(line, elements)!.d).toContain('Q');
        expect(connectorPath({ ...line, routing: 'straight' }, elements)!.d).toBe('M 100 30 L 400 30');
    });

    it('ignores frames, which hold shapes rather than block them', () => {
        const a = shape('rect', 0, 0);
        const b = shape('rect', 400, 0);
        const frame = shape('frame', -50, -50, { w: 700, h: 300 });

        expect(obstaclesBetween(a, b, [a, b, frame])).toEqual([]);
    });
});

describe('labelPoint', () => {
    it('keeps labels off the leg that fanned-out lines share', () => {
        const points = [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
            { x: 100, y: 80 },
            { x: 120, y: 80 },
        ];

        expect(labelPoint(points)).toEqual({ x: 100, y: 40 });
    });
});

describe('routeOrthogonal fallback', () => {
    it('leaves through a far side when both facing sides are boxed in', () => {
        const from = box(0, 0);
        const to = box(400, 0);
        const right = box(110, -40, 20, 140);
        const below = box(-40, 70, 180, 20);
        const points = routeOrthogonal(from, to, [right, below])!;

        expect(points).not.toBeNull();
        expect(points[0]).toEqual({ x: 50, y: 0 });
        expect(crosses(points, right)).toBe(false);
        expect(crosses(points, below)).toBe(false);
    });
});

describe('isBoardElement', () => {
    it('rejects connectors with a port the router does not know', () => {
        const line = connector('a', 'b');

        expect(isBoardElement({ ...line, fromPort: 'left', toPort: null })).toBe(true);
        expect(isBoardElement({ ...line, fromPort: 'middle' })).toBe(false);
    });
});

describe('routing a busy board', () => {
    it('routes 200 connectors among 150 shapes quickly, and re-routes only what a drag touches', () => {
        const shapes = Array.from({ length: 150 }, (_, i) => shape('rect', (i % 15) * 260, Math.floor(i / 15) * 180));
        // Mostly short hops to nearby shapes, plus some that cross a few rows, as on a real diagram.
        const hops = [1, 15, 16, 2, 31];
        const lines = Array.from({ length: 200 }, (_, i) =>
            connector(shapes[i % 118].id, shapes[((i % 118) + hops[i % hops.length]) % 150].id, { routing: 'smart' }),
        );
        const elements = toMap([...shapes, ...lines]);
        const routeAll = (board: typeof elements) => lines.forEach((line) => connectorPath(line, board));

        let started = performance.now();
        routeAll(elements);
        const cold = performance.now() - started;

        const dragged = toMap([...shapes.slice(1), { ...shapes[0], x: shapes[0].x + 10 }, ...lines]);
        started = performance.now();
        routeAll(dragged);
        const warm = performance.now() - started;

        expect(cold).toBeLessThan(1500);
        expect(warm).toBeLessThan(cold / 4);
    });
});
