import type { BoardElement, ConnectorElement, Elements, ShapeElement } from '../types';
import { isConnector, isShape } from './elements';
import { footprint } from './geometry';

export type LayoutDirection = 'right' | 'down';

const LAYER_GAP = 100;
const NODE_GAP = 80;
const COMPONENT_GAP = 100;
const GRID = 10;
const SWEEPS = 6;

/** A shape that moves as one piece: a frame carries everything inside it. */
interface Unit {
    box: { x: number; y: number; w: number; h: number };
    members: ShapeElement[];
}

interface Placed {
    main: number;
    cross: number;
}

function within(inner: ShapeElement, outer: ShapeElement): boolean {
    return (
        inner.id !== outer.id &&
        inner.x >= outer.x &&
        inner.y >= outer.y &&
        inner.x + inner.w <= outer.x + outer.w &&
        inner.y + inner.h <= outer.y + outer.h
    );
}

/**
 * Arranges the chosen shapes (or the whole board) into tidy layers that follow their connectors, keeping the
 * group's top-left corner where it was. Returns the moved shapes, plus any connector whose pinned ports
 * would now point the wrong way.
 */
export function autoLayout(elements: Elements, ids: string[] | null, direction: LayoutDirection): BoardElement[] {
    const shapes = Object.values(elements).filter(isShape);
    const chosen = ids ? shapes.filter((s) => ids.includes(s.id)) : shapes;
    const frames = chosen.filter((s) => s.kind === 'frame');
    const tops = chosen.filter((s) => !frames.some((frame) => within(s, frame)));

    if (tops.length < 2) {
        return [];
    }

    const units: Unit[] = tops.map((top) => ({
        box: footprint(top),
        members: top.kind === 'frame' ? [top, ...shapes.filter((s) => within(s, top))] : [top],
    }));
    const owner = new Map<string, number>();
    units.forEach((unit, i) => unit.members.forEach((member) => owner.set(member.id, i)));

    const connectors = Object.values(elements).filter(isConnector);
    const edges = uniqueEdges(connectors, owner);
    const horizontal = direction === 'right';
    const mainOf = (box: Unit['box']) => (horizontal ? box.x : box.y);
    const crossOf = (box: Unit['box']) => (horizontal ? box.y : box.x);
    const mainSize = (i: number) => (horizontal ? units[i].box.w : units[i].box.h);
    const crossSize = (i: number) => (horizontal ? units[i].box.h : units[i].box.w);

    const placed = new Map<number, Placed>();
    let crossOffset = 0;

    for (const component of components(units.length, edges, (i) => crossOf(units[i].box))) {
        const local = layoutComponent(component, edges, mainSize, crossSize, (i) => mainOf(units[i].box));
        const minCross = Math.min(...component.map((i) => local.get(i)!.cross));
        const maxCross = Math.max(...component.map((i) => local.get(i)!.cross + crossSize(i)));

        component.forEach((i) => {
            const p = local.get(i)!;
            placed.set(i, { main: p.main, cross: p.cross - minCross + crossOffset });
        });

        crossOffset += maxCross - minCross + COMPONENT_GAP;
    }

    const originMain = Math.min(...units.map((u) => mainOf(u.box)));
    const originCross = Math.min(...units.map((u) => crossOf(u.box)));
    const moved: BoardElement[] = [];

    units.forEach((unit, i) => {
        const p = placed.get(i)!;
        const main = snap(originMain + p.main);
        const cross = snap(originCross + p.cross);
        const dx = (horizontal ? main : cross) - unit.box.x;
        const dy = (horizontal ? cross : main) - unit.box.y;

        if (dx !== 0 || dy !== 0) {
            unit.members.forEach((member) => moved.push({ ...member, x: member.x + dx, y: member.y + dy }));
        }
    });

    const repinned = connectors
        .filter(
            (c) =>
                (c.fromPort || c.toPort) &&
                (owner.has(c.from) || owner.has(c.to)) &&
                owner.get(c.from) !== owner.get(c.to),
        )
        .map((c) => ({ ...c, fromPort: null, toPort: null }));

    return [...moved, ...repinned];
}

function snap(value: number): number {
    return Math.round(value / GRID) * GRID;
}

function uniqueEdges(connectors: ConnectorElement[], owner: Map<string, number>): [number, number][] {
    const seen = new Set<string>();
    const edges: [number, number][] = [];

    for (const c of connectors) {
        const from = owner.get(c.from);
        const to = owner.get(c.to);

        if (from === undefined || to === undefined || from === to || seen.has(`${from}>${to}`)) {
            continue;
        }

        seen.add(`${from}>${to}`);
        edges.push([from, to]);
    }

    return edges;
}

/** Connected groups, ordered by where they sit now; shapes with no connections end up in one group of their own. */
function components(count: number, edges: [number, number][], cross: (i: number) => number): number[][] {
    const parent = [...Array(count).keys()];
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));

    edges.forEach(([a, b]) => (parent[find(a)] = find(b)));

    const groups = new Map<number, number[]>();
    const loners: number[] = [];
    const connected = new Set(edges.flat());

    for (let i = 0; i < count; i++) {
        if (!connected.has(i)) {
            loners.push(i);
            continue;
        }

        const root = find(i);
        groups.set(root, [...(groups.get(root) ?? []), i]);
    }

    const ordered = [...groups.values()].sort((a, b) => Math.min(...a.map(cross)) - Math.min(...b.map(cross)));

    return loners.length > 0 ? [...ordered, loners] : ordered;
}

/** A small Sugiyama-style layout: break cycles, assign layers, order each layer by barycenter, then place. */
function layoutComponent(
    nodes: number[],
    allEdges: [number, number][],
    mainSize: (i: number) => number,
    crossSize: (i: number) => number,
    originalMain: (i: number) => number,
): Map<number, Placed> {
    const inComponent = new Set(nodes);
    const edges = acyclic(
        nodes,
        allEdges.filter(([a, b]) => inComponent.has(a) && inComponent.has(b)),
        originalMain,
    );
    const layers: number[][] = [];

    if (edges.length === 0) {
        // Unconnected shapes: a roughly square grid in their current reading order.
        const perRow = Math.ceil(Math.sqrt(nodes.length));
        [...nodes]
            .sort((a, b) => originalMain(a) - originalMain(b))
            .forEach((n, i) => (layers[Math.floor(i / perRow)] ??= []).push(n));
    } else {
        const layer = assignLayers(nodes, edges);
        nodes.forEach((n) => (layers[layer.get(n)!] ??= []).push(n));
    }

    const order = orderLayers(layers, edges);
    const result = new Map<number, Placed>();
    let main = 0;

    order.forEach((row) => {
        const depth = Math.max(...row.map(mainSize));
        row.forEach((n) => result.set(n, { main: main + (depth - mainSize(n)) / 2, cross: 0 }));
        main += depth + LAYER_GAP;
    });

    placeAcross(order, edges, crossSize, result);

    return result;
}

/** Reverses the edges that close a cycle, walking from the shapes that sit earliest on the main axis. */
function acyclic(nodes: number[], edges: [number, number][], originalMain: (i: number) => number): [number, number][] {
    const outgoing = new Map<number, number[]>();
    edges.forEach(([a, b]) => outgoing.set(a, [...(outgoing.get(a) ?? []), b]));

    const state = new Map<number, 'active' | 'done'>();
    const back = new Set<string>();
    const visit = (n: number) => {
        state.set(n, 'active');

        for (const next of outgoing.get(n) ?? []) {
            if (state.get(next) === 'active') {
                back.add(`${n}>${next}`);
            } else if (!state.has(next)) {
                visit(next);
            }
        }

        state.set(n, 'done');
    };

    [...nodes].sort((a, b) => originalMain(a) - originalMain(b)).forEach((n) => state.has(n) || visit(n));

    return edges.map(([a, b]) => (back.has(`${a}>${b}`) ? [b, a] : [a, b]));
}

/** Longest-path layers, then sources pulled forward to sit just before their first successor. */
function assignLayers(nodes: number[], edges: [number, number][]): Map<number, number> {
    const layer = new Map<number, number>(nodes.map((n) => [n, 0]));
    const indegree = new Map<number, number>(nodes.map((n) => [n, 0]));
    edges.forEach(([, b]) => indegree.set(b, indegree.get(b)! + 1));

    const queue = nodes.filter((n) => indegree.get(n) === 0);

    while (queue.length > 0) {
        const n = queue.shift()!;

        edges
            .filter(([a]) => a === n)
            .forEach(([, b]) => {
                layer.set(b, Math.max(layer.get(b)!, layer.get(n)! + 1));
                indegree.set(b, indegree.get(b)! - 1);

                if (indegree.get(b) === 0) {
                    queue.push(b);
                }
            });
    }

    nodes
        .filter((n) => !edges.some(([, b]) => b === n))
        .forEach((n) => {
            const successors = edges.filter(([a]) => a === n).map(([, b]) => layer.get(b)!);

            if (successors.length > 0) {
                layer.set(n, Math.min(...successors) - 1);
            }
        });

    const lowest = Math.min(...layer.values());
    nodes.forEach((n) => layer.set(n, layer.get(n)! - lowest));

    return layer;
}

/** Orders each layer by the average position of its neighbours, sweeping down and up to reduce crossings. */
function orderLayers(layers: number[][], edges: [number, number][]): number[][] {
    const order = layers.map((row) => [...row]);
    const position = new Map<number, number>();
    const index = () => order.forEach((row) => row.forEach((n, i) => position.set(n, i)));
    const neighbours = (n: number, downward: boolean) =>
        edges.filter((e) => e[downward ? 1 : 0] === n).map((e) => e[downward ? 0 : 1]);

    index();

    for (let sweep = 0; sweep < SWEEPS; sweep++) {
        const downward = sweep % 2 === 0;
        const rows = downward ? order.keys() : [...order.keys()].reverse();

        for (const r of rows) {
            const barycenter = new Map(
                order[r].map((n) => {
                    const linked = neighbours(n, downward).map((m) => position.get(m)!);

                    return [
                        n,
                        linked.length > 0 ? linked.reduce((a, b) => a + b, 0) / linked.length : position.get(n)!,
                    ];
                }),
            );

            order[r].sort((a, b) => barycenter.get(a)! - barycenter.get(b)!);
            index();
        }
    }

    return order;
}

/** Lines each shape up with its neighbours across the layers, then nudges each layer apart so nothing overlaps. */
function placeAcross(
    order: number[][],
    edges: [number, number][],
    crossSize: (i: number) => number,
    result: Map<number, Placed>,
) {
    const center = (n: number) => result.get(n)!.cross + crossSize(n) / 2;

    order.forEach((row) =>
        pack(
            row,
            row.map(() => 0),
            crossSize,
            result,
        ),
    );

    for (let sweep = 0; sweep < SWEEPS; sweep++) {
        const downward = sweep % 2 === 0;
        const rows = downward ? order.slice(1) : order.slice(0, -1).reverse();

        for (const row of rows) {
            const desired = row.map((n) => {
                const linked = edges.filter((e) => e[downward ? 1 : 0] === n).map((e) => center(e[downward ? 0 : 1]));

                return linked.length > 0 ? linked.reduce((a, b) => a + b, 0) / linked.length : center(n);
            });

            pack(row, desired, crossSize, result, true);
        }
    }
}

/** Places a layer's shapes in order, as close to their desired centres as the gaps between them allow. */
function pack(
    row: number[],
    desired: number[],
    crossSize: (i: number) => number,
    result: Map<number, Placed>,
    aim = false,
) {
    const starts: number[] = [];
    let end = -Infinity;

    row.forEach((n, i) => {
        const start = aim ? Math.max(desired[i] - crossSize(n) / 2, end + NODE_GAP) : Math.max(0, end + NODE_GAP);
        starts.push(start);
        end = start + crossSize(n);
    });

    const shift = aim
        ? row.reduce((sum, n, i) => sum + desired[i] - (starts[i] + crossSize(n) / 2), 0) / row.length
        : -(end - starts[0]) / 2;

    row.forEach((n, i) => (result.get(n)!.cross = starts[i] + shift));
}
