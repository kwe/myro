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
};

let zCounter = 0;

export function nextZ(): number {
    zCounter += 1;

    return Date.now() + zCounter;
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

export function layered(elements: Elements): {
    frames: ShapeElement[];
    connectors: ConnectorElement[];
    shapes: ShapeElement[];
} {
    const all = Object.values(elements)
        .filter(isBoardElement)
        .sort((a, b) => a.z - b.z);

    return {
        frames: all.filter((e): e is ShapeElement => e.type === 'shape' && e.kind === 'frame'),
        connectors: all.filter((e): e is ConnectorElement => e.type === 'connector'),
        shapes: all.filter((e): e is ShapeElement => e.type === 'shape' && e.kind !== 'frame'),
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

export function bounds(list: ShapeElement[]): { x: number; y: number; w: number; h: number } | null {
    if (list.length === 0) {
        return null;
    }

    const x = Math.min(...list.map((s) => s.x));
    const y = Math.min(...list.map((s) => s.y));
    const right = Math.max(...list.map((s) => s.x + s.w));
    const bottom = Math.max(...list.map((s) => s.y + s.h));

    return { x, y, w: right - x, h: bottom - y };
}
