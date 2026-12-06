export interface User {
    id: number;
    name: string;
    email?: string;
}

export interface NotificationItem {
    id: number;
    kind: 'mention' | 'reply';
    read_at: string | null;
    created_at: string;
    board_id: number;
    board_name: string;
    comment_id: number;
    excerpt: string;
    actor_id: number;
    actor_name: string;
}

export interface SharedProps {
    name: string;
    auth: { user: User | null };
    notifications: { items: NotificationItem[]; unread: number };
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
export type Routing = 'straight' | 'elbow';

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
    parent_id: number | null;
    element_id: string | null;
    body: string;
    resolved_at: string | null;
    resolved_by_id: number | null;
    created_at: string;
    user?: User;
    resolved_by?: User | null;
}
