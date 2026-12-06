import type { ConnectorElement, Elements, ShapeElement, ShapeKind } from '../types';
import { STICKY_COLORS, connector, shape, toMap } from './elements';
import { iconShape } from './shapeLibraries';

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

    const i = (icon: string, x: number, y: number, text?: string): string => {
        const element = iconShape(icon, x, y, text === undefined ? {} : { text });
        list.push(element);

        return element.id;
    };

    return { s, c, i, done: () => toMap(list) };
}

const BLUE = '#e0f2fe';
const INDIGO = '#eef2ff';
const GREEN = '#dcfce7';
const AMBER = '#fef9c3';
const ROSE = '#fee2e2';

// The C4 model's conventional palette: people, the system in scope, its containers, and external systems.
const C4 = {
    person: { fill: '#08427b', stroke: '#073b6f' },
    system: { fill: '#1168bd', stroke: '#0b4884', fontSize: 13 },
    container: { fill: '#2f73b8', stroke: '#245a91', fontSize: 13 },
    external: { fill: '#737373', stroke: '#5c5c5c', fontSize: 13 },
};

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
        key: 'c4-context',
        name: 'C4 system context',
        description: 'A software system, the people who use it and the systems around it.',
        build: () => {
            const { s, c, done } = builder();

            s('text', 40, 0, 'Online shop · System context', { w: 420, fontSize: 20 });

            const customer = s('person', 40, 305, 'Customer\n[Person]', C4.person);
            const shop = s(
                'rounded',
                360,
                300,
                'Online Shop\n[Software System]\nLets customers browse the catalogue and place orders.',
                { ...C4.system, w: 240, h: 120 },
            );
            const payments = s('rounded', 880, 300, 'Payment Provider\n[External System]\nTakes card payments.', {
                ...C4.external,
                w: 220,
                h: 120,
            });
            const email = s('rounded', 360, 560, 'Email Service\n[External System]\nDelivers order confirmations.', {
                ...C4.external,
                w: 240,
                h: 110,
            });
            const warehouse = s(
                'rounded',
                880,
                560,
                'Warehouse System\n[External System]\nPicks, packs and ships orders.',
                { ...C4.external, w: 220, h: 110 },
            );

            c(customer, shop, 'Browses and orders using');
            c(shop, payments, 'Takes payments using');
            c(shop, email, 'Sends emails using');
            c(shop, warehouse, 'Sends orders to');
            c(email, customer, 'Emails', { dashed: true });

            return done();
        },
    },
    {
        key: 'c4-container',
        name: 'C4 containers',
        description: 'Zoom into one system: its apps, data stores and what they talk to.',
        build: () => {
            const { s, c, done } = builder();

            s('text', 40, 0, 'Online shop · Containers', { w: 420, fontSize: 20 });
            s('frame', 220, 180, 'Online Shop [Software System]', { w: 700, h: 500, stroke: '#0b4884' });

            const customer = s('person', 40, 250, 'Customer\n[Person]', C4.person);
            const web = s('rounded', 260, 250, 'Web App\n[Container: React]\nThe storefront in the browser.', {
                ...C4.container,
                w: 220,
                h: 110,
            });
            const api = s('rounded', 660, 250, 'API\n[Container: Rust]\nCatalogue, cart and orders.', {
                ...C4.container,
                w: 220,
                h: 110,
            });
            const db = s('cylinder', 660, 480, 'Database\n[Container: PostgreSQL]\nProducts, carts, orders.', {
                ...C4.container,
                w: 220,
                h: 140,
            });
            const worker = s('rounded', 260, 500, 'Worker\n[Container: Rust]\nSends emails, syncs stock.', {
                ...C4.container,
                w: 220,
                h: 110,
            });
            const payments = s('rounded', 1080, 260, 'Payment Provider\n[External System]', {
                ...C4.external,
                w: 200,
                h: 90,
            });

            c(customer, web, 'Uses [HTTPS]');
            c(web, api, 'Calls [JSON/HTTPS]');
            c(api, db, 'Reads and writes [SQL]');
            c(api, worker, 'Queues jobs', { dashed: true });
            c(worker, db, 'Reads [SQL]', { dashed: true });
            c(api, payments, 'Takes payments [HTTPS]');

            return done();
        },
    },
    {
        key: 'sequence',
        name: 'Sequence diagram',
        description: 'Participants with lifelines and the messages between them, in order.',
        build: () => {
            const { s, c, done } = builder();
            const names = ['Browser', 'API', 'Auth service', 'Database'];
            const spacing = 230;
            const top = 40;
            const bottom = 620;
            const row = (n: number) => 150 + n * 70;

            const columns = names.map((name, n) => {
                const x = 60 + n * spacing;
                const head = s('rect', x, top, name, { w: 140, h: 50, fill: INDIGO });
                const foot = s('rect', x, bottom, name, { w: 140, h: 50, fill: INDIGO });
                c(head, foot, '', { arrow: 'none', dashed: true, stroke: '#9ca3af', routing: 'straight' });

                return { center: x + 70 };
            });

            const messages: [number, number, string, boolean][] = [
                [0, 1, 'POST /login', false],
                [1, 2, 'verify(credentials)', false],
                [2, 3, 'SELECT user', false],
                [3, 2, 'user row', true],
                [2, 1, 'token', true],
                [1, 0, '200 OK + session cookie', true],
            ];

            // Activation bars span each participant's first to last message.
            columns.forEach((column, n) => {
                const rows = messages.flatMap(([from, to], m) => (from === n || to === n ? [m] : []));
                const first = row(Math.min(...rows)) - 20;
                const last = row(Math.max(...rows)) + 20;
                s('rect', column.center - 8, first, '', { w: 16, h: last - first, fill: '#ffffff' });
            });

            // Messages run between small dots on the bars, so each arrow sits on its own row.
            messages.forEach(([from, to, label, reply], m) => {
                const dot = (n: number) =>
                    s('ellipse', columns[n].center - 5, row(m) - 5, '', {
                        w: 10,
                        h: 10,
                        fill: '#4b5563',
                        stroke: '#4b5563',
                    });
                c(dot(from), dot(to), label, { dashed: reply, routing: 'straight' });
            });

            s('sticky', 1000, 120, 'Replies are dashed.\nDrag a dot on a bar to move a message.', {
                fill: STICKY_COLORS[3],
            });

            return done();
        },
    },
    {
        key: 'aws-serverless',
        name: 'AWS serverless app',
        description: 'CloudFront, API Gateway, Lambda, DynamoDB and an SQS worker, using the AWS library.',
        build: () => {
            const { s, c, i, done } = builder();

            s('frame', 170, 40, 'AWS account · eu-west-1', { w: 920, h: 520 });

            const users = i('general:user', 40, 260, 'Users');
            const cdn = i('aws:cloudfront', 240, 260);
            const site = i('aws:s3', 440, 100, 'S3 static site');
            const auth = i('aws:cognito', 440, 420);
            const api = i('aws:api-gateway', 440, 260);
            const fn = i('aws:lambda', 640, 260, 'Orders Lambda');
            const table = i('aws:dynamodb', 840, 100);
            const queue = i('aws:sqs', 840, 260, 'SQS queue');
            const worker = i('aws:lambda', 840, 420, 'Email Lambda');
            const mail = i('aws:ses', 1000, 420);
            const logs = i('aws:cloudwatch', 640, 440);

            c(users, cdn, 'HTTPS');
            c(cdn, site, 'static assets');
            c(cdn, api, '/api');
            c(api, auth, 'authorize', { dashed: true });
            c(api, fn);
            c(fn, table, 'read/write');
            c(fn, queue, 'enqueue', { dashed: true });
            c(queue, worker, 'trigger', { dashed: true });
            c(worker, mail);
            c(fn, logs, 'logs', { dashed: true, stroke: '#9ca3af' });

            return done();
        },
    },
    {
        key: 'kubernetes-app',
        name: 'Kubernetes deployment',
        description: 'Ingress, service, deployment, pods and a stateful database, using the Kubernetes library.',
        build: () => {
            const { s, c, i, done } = builder();

            s('frame', 140, 40, 'Cluster', { w: 980, h: 600 });
            s('frame', 180, 100, 'Namespace: shop', { w: 900, h: 500, stroke: '#3b5bdb' });

            const client = i('general:browser', 20, 300, 'Clients');
            const ingress = i('k8s:ingress', 220, 300);
            const service = i('k8s:service', 380, 300, 'Service: web');
            const deployment = i('k8s:deployment', 540, 300, 'Deployment: web');
            const pods = [150, 300, 450].map((y, n) => i('k8s:pod', 720, y, `Pod web-${n + 1}`));
            const hpa = i('k8s:hpa', 540, 140, 'HPA');
            const config = i('k8s:configmap', 460, 480);
            const secret = i('k8s:secret', 620, 480);
            const db = i('k8s:statefulset', 900, 300, 'StatefulSet: postgres');
            const pvc = i('k8s:pvc', 900, 480, 'PVC: data');

            c(client, ingress, 'HTTPS');
            c(ingress, service);
            c(service, deployment);
            pods.forEach((pod) => c(deployment, pod, '', { dashed: true }));
            pods.forEach((pod) => c(pod, db, '', { stroke: '#9ca3af' }));
            c(hpa, deployment, 'scales', { dashed: true });
            c(config, deployment, 'env', { dashed: true, arrow: 'none' });
            c(secret, deployment, '', { dashed: true, arrow: 'none' });
            c(db, pvc, 'mounts');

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
