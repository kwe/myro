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
    | 'frame'
    | 'icon';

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
    /** The `library:name` key of an icon shape's glyph. */
    icon?: string;
    /** Elements sharing a group id are selected, moved and resized together. */
    groupId?: string | null;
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
    groupId?: string | null;
    z: number;
}

export type BoardElement = ShapeElement | ConnectorElement;

export type Elements = Record<string, BoardElement>;

export interface Board {
    id: number;
    user_id: number;
    name: string;
    elements: Elements;
    tags: string[];
    created_at: string;
    updated_at: string;
    user?: User;
}

export interface Membership {
    role: Role;
    folder_id: number | null;
    favorited_at: string | null;
}

export type DashboardBoard = Omit<Board, 'elements'> & {
    element_count: number;
    matches: string[];
    join: Membership;
};

export interface Folder {
    id: number;
    name: string;
    boards_count: number;
}

export interface BoardFilters {
    q: string;
    folder: number | null;
    tag: string | null;
    favorites: boolean;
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

export type Role = 'viewer' | 'commenter' | 'editor';

export interface Member extends User {
    role: Role;
    is_owner: boolean;
}

export interface Sharing {
    invite_url: string;
    invite_role: Role;
    public_url: string | null;
}

export interface Snapshot {
    id: number;
    board_id: number;
    user_id: number;
    name: string;
    created_at: string;
    user?: User;
}
