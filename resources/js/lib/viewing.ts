import type { Elements, ShapeElement } from '../types';
import { bounds, isShape } from './elements';

export interface Viewport {
    x: number;
    y: number;
    zoom: number;
}

export interface WorldRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Slide {
    id: string;
    title: string;
    rect: WorldRect;
}

export const MIN_ZOOM = 0.1;
/** Fitting someone else's view or a huge frame may zoom out further than the zoom controls go, or it would crop. */
const MIN_FIT_ZOOM = 0.01;
export const MAX_ZOOM = 4;

/** The part of the board a viewport of `width` × `height` screen pixels shows. */
export function visibleRect(viewport: Viewport, width: number, height: number): WorldRect {
    return {
        x: -viewport.x / viewport.zoom,
        y: -viewport.y / viewport.zoom,
        w: width / viewport.zoom,
        h: height / viewport.zoom,
    };
}

/** A viewport that shows all of `rect`, centered, inside a screen of `width` × `height` with `padding` pixels spare. */
export function fitRect(rect: WorldRect, width: number, height: number, padding = 0, maxZoom = MAX_ZOOM): Viewport {
    const room = (size: number) => Math.max(1, size - padding * 2);
    const zoom = Math.min(
        maxZoom,
        Math.max(MIN_FIT_ZOOM, Math.min(room(width) / Math.max(rect.w, 1), room(height) / Math.max(rect.h, 1))),
    );

    return {
        zoom,
        x: width / 2 - (rect.x + rect.w / 2) * zoom,
        y: height / 2 - (rect.y + rect.h / 2) * zoom,
    };
}

/**
 * The board's frames in reading order, one slide each: rows top to bottom, left to right within a row.
 * A board without frames presents as a single overview slide.
 */
export function slides(elements: Elements): Slide[] {
    const shapes = Object.values(elements).filter(isShape);
    const frames = shapes.filter((shape) => shape.kind === 'frame');

    if (frames.length === 0) {
        const box = bounds(shapes);

        return box ? [{ id: 'overview', title: 'Overview', rect: box }] : [];
    }

    return readingOrder(frames).map((frame, index) => ({
        id: frame.id,
        title: frame.text.trim().split('\n')[0] || `Frame ${index + 1}`,
        rect: { x: frame.x, y: frame.y, w: frame.w, h: frame.h },
    }));
}

function readingOrder(frames: ShapeElement[]): ShapeElement[] {
    const rows: ShapeElement[][] = [];

    // Frames start a new row once they begin below the middle of the row's shortest frame, so slightly uneven tops stay together.
    for (const frame of [...frames].sort((a, b) => a.y - b.y || a.x - b.x)) {
        const row = rows.at(-1);
        const rowTop = row?.[0].y ?? 0;
        const rowHeight = row ? Math.min(...row.map((f) => f.h)) : 0;

        if (row && frame.y < rowTop + rowHeight / 2) {
            row.push(frame);
        } else {
            rows.push([frame]);
        }
    }

    return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
}

export function sameRect(a: WorldRect | null, b: WorldRect | null): boolean {
    return a !== null && b !== null && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

export function isWorldRect(value: unknown): value is WorldRect {
    const rect = value as WorldRect | null;

    return (
        typeof rect === 'object' &&
        rect !== null &&
        [rect.x, rect.y, rect.w, rect.h].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
        rect.w > 0 &&
        rect.h > 0
    );
}
