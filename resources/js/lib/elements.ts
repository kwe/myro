import type { BoardElement, ConnectorElement, Elements, Port, ShapeElement, ShapeKind } from '../types';
import { PORTS } from './routing';

export function newId(): string {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export const PALETTE = [
    '#ffffff',
    '#eef2ff',
    '#e0f2fe',
    '#dcfce7',
    '#fef9c3',
    '#ffedd5',
    '#fee2e2',
    '#f3e8ff',
    '#e5e7eb',
    '#1f2937',
];

export const STROKES = [
    '#1f2937',
    '#6366f1',
    '#0284c7',
    '#16a34a',
    '#ca8a04',
    '#ea580c',
    '#dc2626',
    '#9333ea',
    '#9ca3af',
];

export const STICKY_COLORS = ['#fef08a', '#fbcfe8', '#bbf7d0', '#bae6fd', '#fed7aa', '#ddd6fe'];

const DEFAULT_SIZES: Record<ShapeKind, [number, number]> = {
    rect: [160, 80],
    rounded: [160, 80],
    ellipse: [140, 90],
    diamond: [140, 110],
    cylinder: [120, 110],
    cloud: [180, 110],
    hexagon: [150, 90],
    person: [70, 110],
    text: [180, 40],
    sticky: [170, 150],
    frame: [420, 300],
    icon: [64, 64],
};

let zCounter = 0;

export function nextZ(): number {
    zCounter += 1;

    return Date.now() + zCounter;
}

/** A fresh z for copies, ordered like the originals and kept in the back layer if they were in it. */
export function copiedZ<T extends BoardElement>(elements: T[]): Map<string, number> {
    return new Map(
        [...elements]
            .sort((a, b) => Math.abs(a.z) - Math.abs(b.z))
            .map((element) => [element.id, element.z < 0 ? -nextZ() : nextZ()]),
    );
}

export function shape(kind: ShapeKind, x: number, y: number, overrides: Partial<ShapeElement> = {}): ShapeElement {
    const [w, h] = DEFAULT_SIZES[kind];

    return {
        id: newId(),
        type: 'shape',
        kind,
        x,
        y,
        w,
        h,
        text: '',
        fill: kind === 'sticky' ? STICKY_COLORS[0] : kind === 'text' || kind === 'frame' ? 'transparent' : '#ffffff',
        stroke: kind === 'frame' ? '#9ca3af' : '#1f2937',
        fontSize: kind === 'frame' ? 14 : 15,
        z: nextZ(),
        ...overrides,
    };
}

export function connector(from: string, to: string, overrides: Partial<ConnectorElement> = {}): ConnectorElement {
    return {
        id: newId(),
        type: 'connector',
        from,
        to,
        label: '',
        stroke: '#4b5563',
        dashed: false,
        arrow: 'end',
        routing: 'smart',
        z: nextZ(),
        ...overrides,
    };
}

export function isShape(element: BoardElement | undefined): element is ShapeElement {
    return element?.type === 'shape';
}

export function isConnector(element: BoardElement | undefined): element is ConnectorElement {
    return element?.type === 'connector';
}

/** Whether a value from the wire looks enough like an element to render without crashing. */
export function isBoardElement(value: unknown): value is BoardElement {
    if (typeof value !== 'object' || value === null) {
        return false;
    }

    const element = value as Record<string, unknown>;
    const numbers = (...keys: string[]) => keys.every((key) => Number.isFinite(element[key]));

    if (typeof element.id !== 'string' || !numbers('z')) {
        return false;
    }

    const port = (key: string) => element[key] == null || PORTS.includes(element[key] as Port);

    return element.type === 'connector'
        ? typeof element.from === 'string' && typeof element.to === 'string' && port('fromPort') && port('toPort')
        : element.type === 'shape' && numbers('x', 'y', 'w', 'h');
}

/**
 * Paint order: frames, then connectors, then shapes, each sorted by z. Anything sent to back
 * (negative z) goes beneath all of them, so it can sit behind a frame or a connector.
 */
export function layered(elements: Elements): {
    back: ShapeElement[];
    frames: ShapeElement[];
    connectors: ConnectorElement[];
    shapes: ShapeElement[];
} {
    const all = Object.values(elements)
        .filter(isBoardElement)
        .sort((a, b) => a.z - b.z);
    const front = all.filter((e) => e.type === 'connector' || e.z >= 0);

    return {
        back: all.filter((e): e is ShapeElement => e.type === 'shape' && e.z < 0),
        frames: front.filter((e): e is ShapeElement => e.type === 'shape' && e.kind === 'frame'),
        connectors: front.filter((e): e is ConnectorElement => e.type === 'connector'),
        shapes: front.filter((e): e is ShapeElement => e.type === 'shape' && e.kind !== 'frame'),
    };
}

export function connectorsTouching(elements: Elements, ids: Set<string>): ConnectorElement[] {
    return Object.values(elements).filter(
        (element): element is ConnectorElement =>
            element.type === 'connector' && (ids.has(element.from) || ids.has(element.to)),
    );
}

export function toMap(list: BoardElement[]): Elements {
    return Object.fromEntries(list.map((element) => [element.id, element]));
}

/** Where a person's or icon's label sits, relative to the shape, since it hangs outside the shape's box. */
export function outsideLabel(shape: ShapeElement): { x: number; y: number; w: number; h: number } | null {
    switch (shape.kind) {
        case 'person':
            return { x: -30, y: shape.h * 0.8, w: shape.w + 60, h: 40 };
        case 'icon':
            return { x: -50, y: shape.h + 4, w: shape.w + 100, h: 40 };
        default:
            return null;
    }
}

export function bounds(list: ShapeElement[]): { x: number; y: number; w: number; h: number } | null {
    if (list.length === 0) {
        return null;
    }

    const boxes = list.flatMap((s) => {
        const label = s.text ? outsideLabel(s) : null;

        return label ? [s, { x: s.x + label.x, y: s.y + label.y, w: label.w, h: label.h }] : [s];
    });
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + b.w));
    const bottom = Math.max(...boxes.map((b) => b.y + b.h));

    return { x, y, w: right - x, h: bottom - y };
}
