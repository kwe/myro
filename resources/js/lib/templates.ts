import type { ConnectorElement, Elements, ShapeElement, ShapeKind } from '../types';
import { STICKY_COLORS, connector, shape, toMap } from './elements';

export interface Template {
    key: string;
    name: string;
    description: string;
    build: () => Elements;
}

type ShapeOptions = Partial<ShapeElement>;
type ConnectorOptions = Partial<ConnectorElement>;

function builder() {
    const list: (ShapeElement | ConnectorElement)[] = [];

    const s = (kind: ShapeKind, x: number, y: number, text: string, options: ShapeOptions = {}): string => {
        const element = shape(kind, x, y, { text, ...options });
        list.push(element);

        return element.id;
    };

    const c = (from: string, to: string, label = '', options: ConnectorOptions = {}): void => {
        list.push(connector(from, to, { label, ...options }));
    };

    return { s, c, done: () => toMap(list) };
}

const BLUE = '#e0f2fe';
const INDIGO = '#eef2ff';
const GREEN = '#dcfce7';
const AMBER = '#fef9c3';
const ROSE = '#fee2e2';

export const TEMPLATES: Template[] = [
    {
        key: 'blank',
        name: 'Blank board',
        description: 'Start from an empty canvas.',
        build: () => ({}),
    },
    {
        key: 'system-architecture',
        name: 'System architecture',
        description: 'Clients, edge, services, data stores and async workers.',
        build: () => {
            const { s, c, done } = builder();

            s('frame', 380, 40, 'Backend', { w: 700, h: 520 });

            const users = s('person', 80, 250, 'Users');
            const cdn = s('cloud', 200, 230, 'CDN', { fill: BLUE });
            const lb = s('hexagon', 420, 240, 'Load balancer', { fill: INDIGO });
            const api = s('rounded', 640, 120, 'API service', { fill: INDIGO });
            const web = s('rounded', 640, 360, 'Web app', { fill: INDIGO });
            const db = s('cylinder', 900, 90, 'PostgreSQL', { fill: GREEN });
            const cache = s('cylinder', 900, 240, 'Redis cache', { fill: ROSE });
            const queue = s('rect', 880, 410, 'Job queue', { fill: AMBER });
            const worker = s('rounded', 880, 620, 'Workers', { fill: AMBER });

            c(users, cdn, 'HTTPS');
            c(cdn, lb);
            c(lb, api, '/api');
            c(lb, web, '/');
            c(api, db, 'SQL');
            c(api, cache, 'reads');
            c(api, queue, 'enqueue', { dashed: true });
            c(queue, worker, 'consume', { dashed: true });
            c(worker, db, '', { dashed: true, routing: 'elbow' });

            s('sticky', 80, 440, 'Open questions:\n- Multi-region?\n- Cache invalidation strategy');

            return done();
        },
    },
    {
        key: 'flowchart',
        name: 'Flowchart',
        description: 'Start, steps, a decision and an end state.',
        build: () => {
            const { s, c, done } = builder();

            const start = s('ellipse', 300, 40, 'Start', { fill: GREEN });
            const input = s('rect', 290, 180, 'Receive request', { fill: INDIGO });
            const valid = s('diamond', 300, 320, 'Valid?', { fill: AMBER });
            const process = s('rect', 290, 490, 'Process request', { fill: INDIGO });
            const reject = s('rect', 560, 335, 'Return error', { fill: ROSE });
            const end = s('ellipse', 300, 630, 'End', { fill: GREEN });

            c(start, input);
            c(input, valid);
            c(valid, process, 'yes');
            c(valid, reject, 'no');
            c(process, end);
            c(reject, end, '', { routing: 'elbow' });

            return done();
        },
    },
    {
        key: 'cloud-layout',
        name: 'Cloud network layout',
        description: 'A region with public, private and data subnets.',
        build: () => {
            const { s, c, done } = builder();

            s('frame', 160, 40, 'Region', { w: 900, h: 640 });
            s('frame', 200, 100, 'Public subnet', { w: 260, h: 520, stroke: '#0284c7' });
            s('frame', 500, 100, 'Private subnet', { w: 260, h: 520, stroke: '#16a34a' });
            s('frame', 800, 100, 'Data subnet', { w: 220, h: 520, stroke: '#9333ea' });

            const internet = s('cloud', 0, 300, 'Internet', { w: 130, h: 90 });
            const lb = s('hexagon', 255, 200, 'Load balancer', { fill: BLUE });
            const nat = s('rect', 250, 440, 'NAT gateway', { fill: BLUE });
            const app1 = s('rounded', 550, 180, 'App server 1', { fill: GREEN });
            const app2 = s('rounded', 550, 330, 'App server 2', { fill: GREEN });
            const primary = s('cylinder', 850, 180, 'DB primary', { fill: '#f3e8ff' });
            const replica = s('cylinder', 850, 380, 'DB replica', { fill: '#f3e8ff' });
            const storage = s('cylinder', 1120, 300, 'Object storage', { fill: AMBER, w: 140 });

            c(internet, lb, 'HTTPS');
            c(lb, app1);
            c(lb, app2);
            c(app1, primary, 'writes');
            c(app2, replica, 'reads', { dashed: true });
            c(primary, replica, 'replication', { dashed: true });
            c(app2, nat, 'egress', { dashed: true });
            c(primary, storage, 'nightly backups', { dashed: true });

            return done();
        },
    },
    {
        key: 'event-driven',
        name: 'Event-driven services',
        description: 'Gateway, services and an event bus with consumers.',
        build: () => {
            const { s, c, done } = builder();

            const client = s('person', 40, 230, 'Client');
            const gateway = s('hexagon', 170, 240, 'API gateway', { fill: INDIGO });
            const orders = s('rounded', 420, 100, 'Orders service', { fill: GREEN });
            const payments = s('rounded', 420, 260, 'Payments service', { fill: GREEN });
            const users = s('rounded', 420, 420, 'Users service', { fill: GREEN });
            const bus = s('rect', 680, 250, 'Event bus', { fill: AMBER, w: 120, h: 100 });
            const email = s('rounded', 900, 140, 'Email notifier', { fill: BLUE });
            const analytics = s('rounded', 900, 300, 'Analytics', { fill: BLUE });
            const search = s('rounded', 900, 460, 'Search indexer', { fill: BLUE });

            c(client, gateway);
            c(gateway, orders);
            c(gateway, payments);
            c(gateway, users);
            c(orders, bus, 'OrderPlaced', { dashed: true });
            c(payments, bus, 'PaymentCaptured', { dashed: true });
            c(bus, email, '', { dashed: true });
            c(bus, analytics, '', { dashed: true });
            c(bus, search, '', { dashed: true });

            return done();
        },
    },
    {
        key: 'retro',
        name: 'Planning retro',
        description: 'Three columns of sticky notes for a team retrospective.',
        build: () => {
            const { s, done } = builder();
            const columns = [
                { title: 'What went well', color: STICKY_COLORS[2], notes: ['Shipped the MVP', 'Fast code reviews'] },
                { title: 'What to improve', color: STICKY_COLORS[1], notes: ['Flaky CI', 'Unclear ownership'] },
                {
                    title: 'Action items',
                    color: STICKY_COLORS[3],
                    notes: ['Add an on-call rota', 'Fix the flaky tests'],
                },
            ];

            columns.forEach((column, i) => {
                const x = 60 + i * 340;
                s('frame', x, 40, column.title, { w: 310, h: 560 });
                column.notes.forEach((note, j) => s('sticky', x + 60, 100 + j * 180, note, { fill: column.color }));
            });

            return done();
        },
    },
];
