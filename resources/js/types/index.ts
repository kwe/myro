export interface User {
    id: number;
    name: string;
    email?: string;
}

export interface SharedProps {
    name: string;
    auth: { user: User | null };
    status?: string | null;
    [key: string]: unknown;
}

export type ShapeKind =
    | 'rect'
    | 'rounded'
    | 'ellipse'
    | 'diamond'
    | 'cylinder'
    | 'cloud'
    | 'hexagon'
    | 'person'
    | 'text'
    | 'sticky'
    | 'frame';

export interface ShapeElement {
    id: string;
    type: 'shape';
    kind: ShapeKind;
    x: number;
    y: number;
    w: number;
    h: number;
    text: string;
    fill: string;
    stroke: string;
    fontSize: number;
    z: number;
}

export type ArrowStyle = 'end' | 'both' | 'none';
export type Routing = 'straight' | 'elbow' | 'smart';

/** The side of a shape a connector is pinned to; without one it picks the best side itself. */
export type Port = 'top' | 'right' | 'bottom' | 'left';

export interface ConnectorElement {
    id: string;
    type: 'connector';
    from: string;
    to: string;
    label: string;
    stroke: string;
    dashed: boolean;
    arrow: ArrowStyle;
    routing: Routing;
    fromPort?: Port | null;
    toPort?: Port | null;
    z: number;
}

export type BoardElement = ShapeElement | ConnectorElement;

export type Elements = Record<string, BoardElement>;

export interface Board {
    id: number;
    user_id: number;
    name: string;
    elements: Elements;
    created_at: string;
    updated_at: string;
    user?: User;
}

export interface Comment {
    id: number;
    board_id: number;
    user_id: number;
    element_id: string | null;
    body: string;
    created_at: string;
    user?: User;
}
