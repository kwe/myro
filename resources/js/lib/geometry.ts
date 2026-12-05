import type { ConnectorElement, ShapeElement } from '../types';

export interface Point {
    x: number;
    y: number;
}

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
}

export function connectorPath(connector: ConnectorElement, from: ShapeElement, to: ShapeElement): ConnectorPath {
    if (connector.routing === 'elbow') {
        return elbowPath(from, to);
    }

    const start = edgePoint(from, center(to));
    const end = edgePoint(to, center(from));

    return {
        d: `M ${start.x} ${start.y} L ${end.x} ${end.y}`,
        mid: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
    };
}

function elbowPath(from: ShapeElement, to: ShapeElement): ConnectorPath {
    const a = center(from);
    const b = center(to);
    const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);

    if (horizontal) {
        const startX = b.x > a.x ? from.x + from.w : from.x;
        const endX = b.x > a.x ? to.x : to.x + to.w;
        const midX = (startX + endX) / 2;

        return {
            d: `M ${startX} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${endX} ${b.y}`,
            mid: { x: midX, y: (a.y + b.y) / 2 },
        };
    }

    const startY = b.y > a.y ? from.y + from.h : from.y;
    const endY = b.y > a.y ? to.y : to.y + to.h;
    const midY = (startY + endY) / 2;

    return {
        d: `M ${a.x} ${startY} L ${a.x} ${midY} L ${b.x} ${midY} L ${b.x} ${endY}`,
        mid: { x: (a.x + b.x) / 2, y: midY },
    };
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
