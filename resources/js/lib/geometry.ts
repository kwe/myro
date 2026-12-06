import type { ConnectorElement, Elements, Port, ShapeElement } from '../types';
import { isShape } from './elements';
import { textArea } from '../components/board/ShapeView';
import {
    labelPoint,
    obstaclesBetween,
    portPoint,
    roundedPath,
    routeOrthogonal,
    simplify,
    type Point,
    type Rect,
} from './routing';

export type { Point };

export function center(shape: ShapeElement): Point {
    return { x: shape.x + shape.w / 2, y: shape.y + shape.h / 2 };
}

/** The point where a ray from the shape's center towards `toward` leaves its bounding box... */
export function edgePoint(shape: ShapeElement, toward: Point): Point {
    const c = center(shape);
    const dx = toward.x - c.x;
    const dy = toward.y - c.y;

    if (dx === 0 && dy === 0) {
        return c;
    }

    if (shape.kind === 'ellipse') {
        const a = shape.w / 2;
        const b = shape.h / 2;
        const t = 1 / Math.sqrt((dx * dx) / (a * a) + (dy * dy) / (b * b));

        return { x: c.x + dx * t, y: c.y + dy * t };
    }

    if (shape.kind === 'diamond') {
        const t = 1 / (Math.abs(dx) / (shape.w / 2) + Math.abs(dy) / (shape.h / 2));

        return { x: c.x + dx * t, y: c.y + dy * t };
    }

    const sx = dx === 0 ? Infinity : shape.w / 2 / Math.abs(dx);
    const sy = dy === 0 ? Infinity : shape.h / 2 / Math.abs(dy);
    const t = Math.min(sx, sy);

    return { x: c.x + dx * t, y: c.y + dy * t };
}

export interface ConnectorPath {
    d: string;
    mid: Point;
    start: Point;
    end: Point;
}

/** The line a connector draws between its two shapes, or null while either end is missing. */
export function connectorPath(connector: ConnectorElement, elements: Elements): ConnectorPath | null {
    const from = elements[connector.from];
    const to = elements[connector.to];

    if (!isShape(from) || !isShape(to)) {
        return null;
    }

    const { fromPort, toPort } = connector;

    if (connector.routing === 'smart' || (connector.routing === 'elbow' && (fromPort || toPort))) {
        const obstacles =
            connector.routing === 'smart' ? obstaclesBetween(from, to, shapesOf(elements)).map(footprint) : [];
        const points = cachedRoute(from, to, obstacles, fromPort ?? null, toPort ?? null);

        if (points) {
            return polyline(points);
        }
    }

    if (connector.routing === 'straight' || fromPort || toPort) {
        const start = fromPort
            ? portPoint(from, fromPort)
            : edgePoint(from, toPort ? portPoint(to, toPort) : center(to));
        const end = toPort ? portPoint(to, toPort) : edgePoint(to, fromPort ? portPoint(from, fromPort) : center(from));

        return polyline([start, end]);
    }

    return polyline(elbowPoints(from, to));
}

function polyline(points: Point[]): ConnectorPath {
    return { d: roundedPath(points), mid: labelPoint(points), start: points[0], end: points[points.length - 1] };
}

/** The area a shape draws on, including a label that hangs outside its box (actors, frames). */
export function footprint(shape: ShapeElement): Rect {
    const label = textArea(shape);
    const x = Math.min(shape.x, shape.x + label.x);
    const y = Math.min(shape.y, shape.y + label.y);
    const right = Math.max(shape.x + shape.w, shape.x + label.x + label.w);
    const bottom = Math.max(shape.y + shape.h, shape.y + label.y + label.h);

    return { x, y, w: right - x, h: bottom - y };
}

// Every element change re-renders every connector, so remember routes by the geometry they depend on: dragging one
// shape then only re-routes the connectors that touch it or steer around it.
const routes = new Map<string, Point[] | null>();
const MAX_CACHED_ROUTES = 5_000;

function cachedRoute(from: Rect, to: Rect, obstacles: Rect[], fromPort: Port | null, toPort: Port | null) {
    const rect = (r: Rect) => `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}`;
    const key = [rect(from), rect(to), fromPort, toPort, ...obstacles.map(rect)].join('|');

    if (!routes.has(key)) {
        if (routes.size >= MAX_CACHED_ROUTES) {
            routes.clear();
        }

        routes.set(key, routeOrthogonal(from, to, obstacles, fromPort, toPort));
    }

    return routes.get(key)!;
}

const shapeLists = new WeakMap<Elements, ShapeElement[]>();

function shapesOf(elements: Elements): ShapeElement[] {
    let shapes = shapeLists.get(elements);

    if (!shapes) {
        shapes = Object.values(elements).filter(isShape);
        shapeLists.set(elements, shapes);
    }

    return shapes;
}

function elbowPoints(from: ShapeElement, to: ShapeElement): Point[] {
    const a = center(from);
    const b = center(to);
    const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);

    if (horizontal) {
        const startX = b.x > a.x ? from.x + from.w : from.x;
        const endX = b.x > a.x ? to.x : to.x + to.w;
        const midX = (startX + endX) / 2;

        return simplify([
            { x: startX, y: a.y },
            { x: midX, y: a.y },
            { x: midX, y: b.y },
            { x: endX, y: b.y },
        ]);
    }

    const startY = b.y > a.y ? from.y + from.h : from.y;
    const endY = b.y > a.y ? to.y : to.y + to.h;
    const midY = (startY + endY) / 2;

    return simplify([
        { x: a.x, y: startY },
        { x: a.x, y: midY },
        { x: b.x, y: midY },
        { x: b.x, y: endY },
    ]);
}

export function intersects(shape: ShapeElement, rect: { x: number; y: number; w: number; h: number }): boolean {
    return (
        shape.x < rect.x + rect.w &&
        shape.x + shape.w > rect.x &&
        shape.y < rect.y + rect.h &&
        shape.y + shape.h > rect.y
    );
}

export function normalizeRect(a: Point, b: Point): { x: number; y: number; w: number; h: number } {
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}
