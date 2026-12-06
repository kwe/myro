import type { Port, ShapeElement } from '../types';

export interface Point {
    x: number;
    y: number;
}

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export const PORTS: Port[] = ['top', 'right', 'bottom', 'left'];

const DIRECTIONS: Point[] = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
];

/** How far routes keep clear of shapes. */
export const CLEARANCE = 20;

/** A bend costs as much as this many pixels of extra line, so routes prefer fewer turns. */
const BEND_COST = 40;

// Running along a shape's clearance line is allowed but slightly dearer than a channel's middle, so routes centre themselves.
const EDGE_HUG_COST = 0.05;

// Leaving or entering through a side that doesn't face the other shape must save a few bends to be worth it.
const SIDE_PORT_COST = 120;

const EPSILON = 0.5;

export function portPoint(shape: Rect, port: Port): Point {
    switch (port) {
        case 'top':
            return { x: shape.x + shape.w / 2, y: shape.y };
        case 'right':
            return { x: shape.x + shape.w, y: shape.y + shape.h / 2 };
        case 'bottom':
            return { x: shape.x + shape.w / 2, y: shape.y + shape.h };
        case 'left':
            return { x: shape.x, y: shape.y + shape.h / 2 };
    }
}

/** The port closest to `point`, if it is within `reach` of it. */
export function nearestPort(shape: Rect, point: Point, reach: number): Port | null {
    let best: Port | null = null;
    let bestDistance = reach;

    for (const port of PORTS) {
        const p = portPoint(shape, port);
        const distance = Math.hypot(p.x - point.x, p.y - point.y);

        if (distance <= bestDistance) {
            best = port;
            bestDistance = distance;
        }
    }

    return best;
}

/** The two sides of `shape` that face `other`, the more direct one first. */
function facingPorts(shape: Rect, other: Rect): Port[] {
    const dx = other.x + other.w / 2 - (shape.x + shape.w / 2);
    const dy = other.y + other.h / 2 - (shape.y + shape.h / 2);
    const horizontal: Port = dx >= 0 ? 'right' : 'left';
    const vertical: Port = dy >= 0 ? 'bottom' : 'top';

    return Math.abs(dx) / (shape.w + other.w) >= Math.abs(dy) / (shape.h + other.h)
        ? [horizontal, vertical]
        : [vertical, horizontal];
}

function inflate(rect: Rect, by: number): Rect {
    return { x: rect.x - by, y: rect.y - by, w: rect.w + by * 2, h: rect.h + by * 2 };
}

function strictlyInside(point: Point, rect: Rect): boolean {
    return (
        point.x > rect.x + EPSILON &&
        point.x < rect.x + rect.w - EPSILON &&
        point.y > rect.y + EPSILON &&
        point.y < rect.y + rect.h - EPSILON
    );
}

function overlaps(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function contains(outer: Rect, inner: Rect): boolean {
    return (
        inner.x >= outer.x &&
        inner.y >= outer.y &&
        inner.x + inner.w <= outer.x + outer.w &&
        inner.y + inner.h <= outer.y + outer.h
    );
}

function union(rects: Rect[]): Rect {
    const x = Math.min(...rects.map((r) => r.x));
    const y = Math.min(...rects.map((r) => r.y));
    const right = Math.max(...rects.map((r) => r.x + r.w));
    const bottom = Math.max(...rects.map((r) => r.y + r.h));

    return { x, y, w: right - x, h: bottom - y };
}

/**
 * The shapes a route between `from` and `to` has to steer around: everything near the pair that isn't a frame
 * or a shape enclosing either end, widened twice so a detour around one obstacle also sees its neighbours.
 */
export function obstaclesBetween(from: ShapeElement, to: ShapeElement, shapes: ShapeElement[]): ShapeElement[] {
    const candidates = shapes.filter(
        (s) =>
            s.id !== from.id &&
            s.id !== to.id &&
            s.kind !== 'frame' &&
            !contains(s, from) &&
            !contains(s, to) &&
            !overlaps(s, from) &&
            !overlaps(s, to),
    );
    const chosen = new Set<ShapeElement>();
    let region = inflate(union([from, to]), CLEARANCE * 3);

    for (let pass = 0; pass < 3; pass++) {
        candidates.filter((s) => overlaps(s, region)).forEach((s) => chosen.add(s));

        if (chosen.size === 0) {
            break;
        }

        region = inflate(union([region, ...chosen]), CLEARANCE * 3);
    }

    return [...chosen];
}

interface Route {
    points: Point[];
    cost: number;
}

/**
 * Routes an orthogonal line from `from` to `to` that keeps clear of `obstacles`, leaving and entering through
 * the given ports, or through whichever facing ports give the shortest route with the fewest bends.
 * Returns null when the shapes overlap or every way out is blocked.
 */
export function routeOrthogonal(
    from: Rect,
    to: Rect,
    obstacles: Rect[],
    fromPort?: Port | null,
    toPort?: Port | null,
): Point[] | null {
    const gap = Math.max(
        to.x - (from.x + from.w),
        from.x - (to.x + to.w),
        to.y - (from.y + from.h),
        from.y - (to.y + to.h),
    );

    if (gap <= 2) {
        return null;
    }

    const endClearance = Math.min(CLEARANCE, gap / 2 - 1);
    const blocked = [
        inflate(from, endClearance),
        inflate(to, endClearance),
        ...obstacles.map((o) => inflate(o, CLEARANCE)),
    ];

    const facingFrom = facingPorts(from, to);
    const facingTo = facingPorts(to, from);
    const best =
        bestRoute(from, to, fromPort ? [fromPort] : facingFrom, toPort ? [toPort] : facingTo, endClearance, blocked) ??
        // Both facing sides are boxed in: try every side before giving up on avoiding obstacles.
        bestRoute(
            from,
            to,
            fromPort ? [fromPort] : withRest(facingFrom),
            toPort ? [toPort] : withRest(facingTo),
            endClearance,
            blocked,
        );

    return best ? simplify(best.points) : null;
}

function withRest(ports: Port[]): Port[] {
    return [...ports, ...PORTS.filter((port) => !ports.includes(port))];
}

/** The cheapest route over the given ports, where each step down either list costs a little extra. */
function bestRoute(
    from: Rect,
    to: Rect,
    starts: Port[],
    ends: Port[],
    endClearance: number,
    blocked: Rect[],
): Route | null {
    let best: Route | null = null;

    starts.forEach((start, i) =>
        ends.forEach((end, j) => {
            const route = search(from, start, to, end, endClearance, blocked);
            const cost = (route?.cost ?? Infinity) + (i + j) * SIDE_PORT_COST;

            if (route && (!best || cost < best.cost)) {
                best = { points: route.points, cost };
            }
        }),
    );

    return best;
}

class Heap {
    private items: [number, number][] = [];

    get size() {
        return this.items.length;
    }

    push(cost: number, state: number) {
        const items = this.items;
        items.push([cost, state]);
        let i = items.length - 1;

        while (i > 0) {
            const parent = (i - 1) >> 1;

            if (items[parent][0] <= items[i][0]) {
                break;
            }

            [items[parent], items[i]] = [items[i], items[parent]];
            i = parent;
        }
    }

    pop(): [number, number] {
        const items = this.items;
        const top = items[0];
        const last = items.pop()!;

        if (items.length > 0) {
            items[0] = last;
            let i = 0;

            for (;;) {
                const left = i * 2 + 1;
                const right = left + 1;
                let smallest = i;

                if (left < items.length && items[left][0] < items[smallest][0]) {
                    smallest = left;
                }
                if (right < items.length && items[right][0] < items[smallest][0]) {
                    smallest = right;
                }
                if (smallest === i) {
                    break;
                }

                [items[smallest], items[i]] = [items[i], items[smallest]];
                i = smallest;
            }
        }

        return top;
    }
}

function sortedUnique(values: number[]): number[] {
    return [...new Set(values.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);
}

/** Dijkstra over a sparse grid built from the obstacles' clearance lines, the channels between them, and the ports. */
function search(
    from: Rect,
    fromPort: Port,
    to: Rect,
    toPort: Port,
    endClearance: number,
    blocked: Rect[],
): Route | null {
    const startDir = PORTS.indexOf(fromPort);
    const endDir = PORTS.indexOf(toPort);
    const start = portPoint(from, fromPort);
    const end = portPoint(to, toPort);
    const startStub = {
        x: start.x + DIRECTIONS[startDir].x * endClearance,
        y: start.y + DIRECTIONS[startDir].y * endClearance,
    };
    const endStub = { x: end.x + DIRECTIONS[endDir].x * endClearance, y: end.y + DIRECTIONS[endDir].y * endClearance };

    if (blocked.some((rect) => strictlyInside(startStub, rect) || strictlyInside(endStub, rect))) {
        return null;
    }

    const edgeXs = sortedUnique(blocked.flatMap((r) => [r.x, r.x + r.w]));
    const edgeYs = sortedUnique(blocked.flatMap((r) => [r.y, r.y + r.h]));
    const channels = (edges: number[]) => edges.slice(1).map((value, i) => (value + edges[i]) / 2);
    const xs = sortedUnique([...edgeXs, ...channels(edgeXs), startStub.x, endStub.x, (startStub.x + endStub.x) / 2]);
    const ys = sortedUnique([...edgeYs, ...channels(edgeYs), startStub.y, endStub.y, (startStub.y + endStub.y) / 2]);
    const hugsX = new Set(edgeXs.filter((x) => x !== startStub.x && x !== endStub.x));
    const hugsY = new Set(edgeYs.filter((y) => y !== startStub.y && y !== endStub.y));
    const index = (col: number, row: number) => row * xs.length + col;
    const { nodeFree, rightFree, downFree } = freeGrid(xs, ys, blocked);

    const startNode = index(xs.indexOf(round(startStub.x)), ys.indexOf(round(startStub.y)));
    const endNode = index(xs.indexOf(round(endStub.x)), ys.indexOf(round(endStub.y)));
    const arriveDir = (endDir + 2) % 4;
    const best = new Float64Array(xs.length * ys.length * 4).fill(Infinity);
    const previous = new Int32Array(xs.length * ys.length * 4).fill(-1);
    const heap = new Heap();

    best[startNode * 4 + startDir] = 0;
    heap.push(0, startNode * 4 + startDir);

    let finish = -1;
    let finishCost = Infinity;

    while (heap.size > 0) {
        const [cost, state] = heap.pop();

        if (cost > best[state] || cost >= finishCost) {
            continue;
        }

        const node = state >> 2;
        const dir = state & 3;

        if (node === endNode) {
            const total = cost + (dir === arriveDir ? 0 : BEND_COST);

            if (total < finishCost) {
                finish = state;
                finishCost = total;
            }

            continue;
        }

        const col = node % xs.length;
        const row = (node - col) / xs.length;

        for (let next = 0; next < 4; next++) {
            if (next === (dir + 2) % 4) {
                continue;
            }

            const nextCol = col + DIRECTIONS[next].x;
            const nextRow = row + DIRECTIONS[next].y;

            if (nextCol < 0 || nextRow < 0 || nextCol >= xs.length || nextRow >= ys.length) {
                continue;
            }

            const nextNode = index(nextCol, nextRow);
            const a = { x: xs[col], y: ys[row] };
            const b = { x: xs[nextCol], y: ys[nextRow] };

            const edgeFree =
                next === 1
                    ? rightFree[node]
                    : next === 3
                      ? rightFree[nextNode]
                      : next === 2
                        ? downFree[node]
                        : downFree[nextNode];

            if (!nodeFree[nextNode] || !edgeFree) {
                continue;
            }

            const length = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
            const hugging = next % 2 === 0 ? hugsX.has(a.x) : hugsY.has(a.y);
            const nextCost = cost + length * (hugging ? 1 + EDGE_HUG_COST : 1) + (next === dir ? 0 : BEND_COST);
            const nextState = nextNode * 4 + next;

            if (nextCost < best[nextState]) {
                best[nextState] = nextCost;
                previous[nextState] = state;
                heap.push(nextCost, nextState);
            }
        }
    }

    if (finish < 0) {
        return null;
    }

    const path: Point[] = [];

    for (let state = finish; state >= 0; state = previous[state]) {
        const node = state >> 2;
        const col = node % xs.length;
        path.unshift({ x: xs[col], y: ys[(node - col) / xs.length] });
    }

    return { points: [start, ...path, end], cost: finishCost };
}

/**
 * Marks which grid nodes, and which edges to the node on their right and below, lie outside every blocked area.
 * Built once per search from each area's span of grid lines, so the search itself never scans the obstacles.
 */
function freeGrid(xs: number[], ys: number[], blocked: Rect[]) {
    const index = (col: number, row: number) => row * xs.length + col;
    const nodeFree = new Uint8Array(xs.length * ys.length).fill(1);
    const rightFree = new Uint8Array(xs.length * ys.length).fill(1);
    const downFree = new Uint8Array(xs.length * ys.length).fill(1);
    const inside = (value: number, start: number, size: number) =>
        value > start + EPSILON && value < start + size - EPSILON;
    const spans = (lines: number[], start: number, size: number) => ({
        on: lines.flatMap((v, i) => (inside(v, start, size) ? [i] : [])),
        between: lines.slice(1).flatMap((v, i) => (inside((v + lines[i]) / 2, start, size) ? [i] : [])),
    });

    for (const rect of blocked) {
        const cols = spans(xs, rect.x, rect.w);
        const rows = spans(ys, rect.y, rect.h);

        rows.on.forEach((row) => {
            cols.on.forEach((col) => (nodeFree[index(col, row)] = 0));
            cols.between.forEach((col) => (rightFree[index(col, row)] = 0));
        });
        cols.on.forEach((col) => rows.between.forEach((row) => (downFree[index(col, row)] = 0)));
    }

    return { nodeFree, rightFree, downFree };
}

function round(value: number): number {
    return Math.round(value * 100) / 100;
}

/** Drops repeated points and the middle of any three in a line. */
export function simplify(points: Point[]): Point[] {
    const result: Point[] = [];

    for (const point of points) {
        const last = result[result.length - 1];

        if (last && last.x === point.x && last.y === point.y) {
            continue;
        }

        const beforeLast = result[result.length - 2];

        if (
            beforeLast &&
            ((beforeLast.x === last.x && last.x === point.x) || (beforeLast.y === last.y && last.y === point.y))
        ) {
            result[result.length - 1] = point;
            continue;
        }

        result.push(point);
    }

    return result;
}

/** An SVG path through `points` with softly rounded corners. */
export function roundedPath(points: Point[], radius = 8): string {
    if (points.length < 3) {
        return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    }

    let d = `M ${points[0].x} ${points[0].y}`;

    for (let i = 1; i < points.length - 1; i++) {
        const [prev, corner, next] = [points[i - 1], points[i], points[i + 1]];
        const r = Math.min(
            radius,
            Math.hypot(corner.x - prev.x, corner.y - prev.y) / 2,
            Math.hypot(next.x - corner.x, next.y - corner.y) / 2,
        );
        const into = towards(corner, prev, r);
        const out = towards(corner, next, r);

        d += ` L ${into.x} ${into.y} Q ${corner.x} ${corner.y} ${out.x} ${out.y}`;
    }

    const last = points[points.length - 1];

    return `${d} L ${last.x} ${last.y}`;
}

function towards(from: Point, to: Point, distance: number): Point {
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;

    return { x: from.x + ((to.x - from.x) / length) * distance, y: from.y + ((to.y - from.y) / length) * distance };
}

/**
 * Where a connector's label sits: the middle of its longest leg after the first, since lines that fan out of
 * the same port share that first leg and their labels would pile up there. Falls back to the halfway point.
 */
export function labelPoint(points: Point[]): Point {
    let best = -1;
    let bestLength = 40;

    for (let i = 2; i < points.length; i++) {
        const length = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);

        if (length > bestLength) {
            best = i;
            bestLength = length;
        }
    }

    return best > 0
        ? { x: (points[best - 1].x + points[best].x) / 2, y: (points[best - 1].y + points[best].y) / 2 }
        : midpoint(points);
}

/** The point halfway along a polyline, where its label sits. */
export function midpoint(points: Point[]): Point {
    const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
    let remaining = lengths.reduce((sum, l) => sum + l, 0) / 2;

    for (let i = 0; i < lengths.length; i++) {
        if (remaining <= lengths[i] && lengths[i] > 0) {
            const t = remaining / lengths[i];

            return {
                x: points[i].x + (points[i + 1].x - points[i].x) * t,
                y: points[i].y + (points[i + 1].y - points[i].y) * t,
            };
        }

        remaining -= lengths[i];
    }

    return points[0];
}
