import type { ShapeElement } from '../types';
import { shape } from './elements';

/*
 * Every glyph here is drawn for Myro on a 24×24 grid. We deliberately don't bundle the vendors' official icon
 * sets: their terms allow drawing diagrams with them but not redistributing them inside another product.
 */
const GLYPHS = {
    compute:
        'M7 7h10v10H7z M10 10h4v4h-4z M9 4v3 M12 4v3 M15 4v3 M9 17v3 M12 17v3 M15 17v3 M4 9h3 M4 12h3 M4 15h3 M17 9h3 M17 12h3 M17 15h3',
    server: 'M4 4h16v6H4z M4 14h16v6H4z M7 7h1 M7 17h1 M12 7h5 M12 17h5',
    function: 'M6 4h3l7 16h3 M12.2 11.5L6 20',
    container: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9',
    cluster:
        'M12 3l7 3.4 1.7 7.6-4.8 6H8.1l-4.8-6L5 6.4z M12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 100-5z M12 6v3.5 M12 14.5V18 M8 12h1.5 M14.5 12H16',
    bucket: 'M4 6c0 1.7 3.6 3 8 3s8-1.3 8-3-3.6-3-8-3-8 1.3-8 3z M4 6l2 13c.3 1.2 2.8 2 6 2s5.7-.8 6-2l2-13',
    disk: 'M12 4a8 8 0 100 16 8 8 0 100-16z M12 10a2 2 0 100 4 2 2 0 100-4z',
    registry: 'M4 14h7v6H4z M13 14h7v6h-7z M8.5 5h7v6h-7z',
    database:
        'M5 6c0 1.7 3.1 3 7 3s7-1.3 7-3-3.1-3-7-3-7 1.3-7 3z M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6 M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
    table: 'M4 5h16v14H4z M4 10h16 M4 15h16 M10 5v14',
    cache: 'M13 3L5 14h6l-1 7 8-11h-6z',
    network:
        'M12 3a2 2 0 100 4 2 2 0 100-4z M5 16a2 2 0 100 4 2 2 0 100-4z M19 16a2 2 0 100 4 2 2 0 100-4z M11 6.8L6 16.2 M13 6.8l5 9.4 M7 18h10',
    gateway: 'M8 4h8l4 8-4 8H8l-4-8z M9 12h6 M13 10l2 2-2 2',
    balancer: 'M3 12h5 M8 12c3 0 4-6 8-6h4 M8 12h12 M8 12c3 0 4 6 8 6h4',
    globe: 'M12 3a9 9 0 100 18 9 9 0 100-18z M3 12h18 M12 3c-3 3-3 15 0 18 M12 3c3 3 3 15 0 18',
    signpost: 'M12 3v18 M6 5h11l2 2.5-2 2.5H6z M18 12H7l-2 2.5L7 17h11z',
    queue: 'M3 8h4v8H3z M9.5 8h4v8h-4z M16 12h5 M19 10l2 2-2 2',
    topic: 'M12 10a2 2 0 100 4 2 2 0 100-4z M7.8 7.8a6 6 0 000 8.4 M16.2 7.8a6 6 0 010 8.4 M5 5a10 10 0 000 14 M19 5a10 10 0 010 14',
    stream: 'M3 8c3-3 6 3 9 0s6 3 9 0 M3 12c3-3 6 3 9 0s6 3 9 0 M3 16c3-3 6 3 9 0s6 3 9 0',
    workflow: 'M4 4h6v5H4z M14 15h6v5h-6z M7 9v4a2 2 0 002 2h5',
    email: 'M3 6h18v12H3z M3 6l9 7 9-7',
    lock: 'M6 11h12v9H6z M8 11V8a4 4 0 018 0v3 M12 14.5v2',
    key: 'M8 11a4 4 0 100 8 4 4 0 100-8z M11 12l8-8 M16 7l2 2 M14 9l2 2',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4',
    user: 'M12 4a4 4 0 100 8 4 4 0 100-8z M4 21c0-4 3.6-7 8-7s8 3 8 7',
    mobile: 'M7 3h10v18H7z M11 18h2',
    browser: 'M3 5h18v14H3z M3 9h18 M6 7h1 M9 7h1',
    monitor: 'M4 4v16h16 M7 15l4-5 3 3 5-7',
    ml: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z M19 2v4 M17 4h4',
    analytics: 'M4 20h16 M7 20v-6 M12 20V8 M17 20V10',
    search: 'M10 4a6 6 0 100 12 6 6 0 100-12z M14.5 14.5L20 20',
    pod: 'M12 4l7 4v8l-7 4-7-4V8z M5 8l7 4 7-4 M12 12v8',
    deployment:
        'M12 8l4 2.3v4.4L12 17l-4-2.3v-4.4z M4.5 9A8 8 0 0118 6.5 M19.5 15A8 8 0 016 17.5 M18 3v3.5h-3.5 M6 21v-3.5h3.5',
    replicas: 'M8 8h12v12H8z M4 16V4h12',
    stateful:
        'M4 6c0 1.4 2 2.5 4.5 2.5S13 7.4 13 6s-2-2.5-4.5-2.5S4 4.6 4 6z M4 6v5c0 1.4 2 2.5 4.5 2.5S13 12.4 13 11V6 M11 13c0 1.4 2 2.5 4.5 2.5S20 14.4 20 13s-2-2.5-4.5-2.5 M11 13v5c0 1.4 2 2.5 4.5 2.5S20 19.4 20 18v-5',
    daemon: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
    job: 'M5 4h14v16H5z M8 10l2 2 4-4 M8 16h8',
    clock: 'M12 3a9 9 0 100 18 9 9 0 100-18z M12 7v5l3 2',
    service: 'M12 9a3 3 0 100 6 3 3 0 100-6z M12 3v6 M12 15v6 M3 12h6 M15 12h6',
    ingress: 'M3 12h11 M10 8l4 4-4 4 M14 4h6v16h-6',
    document: 'M6 3h9l4 4v14H6z M15 3v4h4 M9 12h7 M9 16h7',
    namespace: 'M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M10.5 4h3 M10.5 20h3 M4 10.5v3 M20 10.5v3',
    volume: 'M4 7h16v10H4z M8 7v10 M15 12h2',
    claim: 'M4 7h16v10H4z M8 7v10 M12.5 10.5l2 2 3-3',
    scale: 'M4 14v6h6 M4 20l6-6 M20 10V4h-6 M20 4l-6 6',
    unknown: 'M5 5h14v14H5z M9.5 9.5a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4 M12 16.5v.5',
} as const;

export type GlyphKey = keyof typeof GLYPHS;

const CATEGORY_COLORS = {
    compute: '#ea580c',
    storage: '#16a34a',
    database: '#2563eb',
    networking: '#7c3aed',
    integration: '#db2777',
    security: '#dc2626',
    operations: '#0d9488',
    analytics: '#0891b2',
    general: '#475569',
    kubernetes: '#3b5bdb',
} as const;

type Category = keyof typeof CATEGORY_COLORS;

const GLYPH_CATEGORIES: Record<GlyphKey, Category> = {
    compute: 'compute',
    server: 'compute',
    function: 'compute',
    container: 'compute',
    cluster: 'compute',
    bucket: 'storage',
    disk: 'storage',
    registry: 'storage',
    database: 'database',
    table: 'database',
    cache: 'database',
    network: 'networking',
    gateway: 'networking',
    balancer: 'networking',
    globe: 'networking',
    signpost: 'networking',
    queue: 'integration',
    topic: 'integration',
    stream: 'integration',
    workflow: 'integration',
    email: 'integration',
    lock: 'security',
    key: 'security',
    shield: 'security',
    user: 'general',
    mobile: 'general',
    browser: 'general',
    monitor: 'operations',
    ml: 'analytics',
    analytics: 'analytics',
    search: 'analytics',
    pod: 'kubernetes',
    deployment: 'kubernetes',
    replicas: 'kubernetes',
    stateful: 'kubernetes',
    daemon: 'kubernetes',
    job: 'kubernetes',
    clock: 'kubernetes',
    service: 'kubernetes',
    ingress: 'kubernetes',
    document: 'kubernetes',
    namespace: 'kubernetes',
    volume: 'kubernetes',
    claim: 'kubernetes',
    scale: 'kubernetes',
    unknown: 'general',
};

export interface LibraryIcon {
    /** The `library:name` key stored on the element, so boards keep working if a library's labels change. */
    key: string;
    name: string;
    glyph: GlyphKey;
    color: string;
}

export interface ShapeLibrary {
    key: string;
    name: string;
    icons: LibraryIcon[];
}

function library(key: string, name: string, entries: [string, string, GlyphKey][], color?: string): ShapeLibrary {
    return {
        key,
        name,
        icons: entries.map(([slug, label, glyph]) => ({
            key: `${key}:${slug}`,
            name: label,
            glyph,
            color: color ?? CATEGORY_COLORS[GLYPH_CATEGORIES[glyph]],
        })),
    };
}

export const LIBRARIES: ShapeLibrary[] = [
    library('general', 'General', [
        ['user', 'User', 'user'],
        ['browser', 'Browser', 'browser'],
        ['mobile', 'Mobile app', 'mobile'],
        ['internet', 'Internet', 'globe'],
        ['server', 'Server', 'server'],
        ['database', 'Database', 'database'],
        ['queue', 'Queue', 'queue'],
        ['cache', 'Cache', 'cache'],
        ['firewall', 'Firewall', 'shield'],
        ['email', 'Email', 'email'],
    ]),
    library('aws', 'AWS', [
        ['ec2', 'EC2', 'compute'],
        ['lambda', 'Lambda', 'function'],
        ['ecs', 'ECS', 'container'],
        ['fargate', 'Fargate', 'container'],
        ['eks', 'EKS', 'cluster'],
        ['s3', 'S3', 'bucket'],
        ['ebs', 'EBS', 'disk'],
        ['ecr', 'ECR', 'registry'],
        ['rds', 'RDS', 'database'],
        ['aurora', 'Aurora', 'database'],
        ['dynamodb', 'DynamoDB', 'table'],
        ['elasticache', 'ElastiCache', 'cache'],
        ['vpc', 'VPC', 'network'],
        ['api-gateway', 'API Gateway', 'gateway'],
        ['elb', 'Elastic Load Balancing', 'balancer'],
        ['cloudfront', 'CloudFront', 'globe'],
        ['route-53', 'Route 53', 'signpost'],
        ['sqs', 'SQS', 'queue'],
        ['sns', 'SNS', 'topic'],
        ['eventbridge', 'EventBridge', 'topic'],
        ['kinesis', 'Kinesis', 'stream'],
        ['step-functions', 'Step Functions', 'workflow'],
        ['ses', 'SES', 'email'],
        ['iam', 'IAM', 'key'],
        ['cognito', 'Cognito', 'user'],
        ['secrets-manager', 'Secrets Manager', 'lock'],
        ['waf', 'WAF', 'shield'],
        ['cloudwatch', 'CloudWatch', 'monitor'],
        ['sagemaker', 'SageMaker', 'ml'],
        ['redshift', 'Redshift', 'analytics'],
        ['opensearch', 'OpenSearch', 'search'],
    ]),
    library('gcp', 'Google Cloud', [
        ['compute-engine', 'Compute Engine', 'compute'],
        ['cloud-functions', 'Cloud Functions', 'function'],
        ['cloud-run', 'Cloud Run', 'container'],
        ['app-engine', 'App Engine', 'server'],
        ['gke', 'GKE', 'cluster'],
        ['cloud-storage', 'Cloud Storage', 'bucket'],
        ['persistent-disk', 'Persistent Disk', 'disk'],
        ['artifact-registry', 'Artifact Registry', 'registry'],
        ['cloud-sql', 'Cloud SQL', 'database'],
        ['spanner', 'Spanner', 'database'],
        ['firestore', 'Firestore', 'table'],
        ['bigtable', 'Bigtable', 'table'],
        ['memorystore', 'Memorystore', 'cache'],
        ['vpc', 'VPC', 'network'],
        ['api-gateway', 'API Gateway', 'gateway'],
        ['load-balancing', 'Cloud Load Balancing', 'balancer'],
        ['cloud-cdn', 'Cloud CDN', 'globe'],
        ['cloud-dns', 'Cloud DNS', 'signpost'],
        ['pubsub', 'Pub/Sub', 'topic'],
        ['cloud-tasks', 'Cloud Tasks', 'queue'],
        ['dataflow', 'Dataflow', 'stream'],
        ['workflows', 'Workflows', 'workflow'],
        ['iam', 'IAM', 'key'],
        ['secret-manager', 'Secret Manager', 'lock'],
        ['cloud-armor', 'Cloud Armor', 'shield'],
        ['cloud-monitoring', 'Cloud Monitoring', 'monitor'],
        ['vertex-ai', 'Vertex AI', 'ml'],
        ['bigquery', 'BigQuery', 'analytics'],
    ]),
    library('azure', 'Azure', [
        ['virtual-machines', 'Virtual Machines', 'compute'],
        ['functions', 'Functions', 'function'],
        ['app-service', 'App Service', 'server'],
        ['container-apps', 'Container Apps', 'container'],
        ['aks', 'AKS', 'cluster'],
        ['blob-storage', 'Blob Storage', 'bucket'],
        ['managed-disks', 'Managed Disks', 'disk'],
        ['container-registry', 'Container Registry', 'registry'],
        ['sql-database', 'SQL Database', 'database'],
        ['cosmos-db', 'Cosmos DB', 'table'],
        ['cache-for-redis', 'Cache for Redis', 'cache'],
        ['virtual-network', 'Virtual Network', 'network'],
        ['api-management', 'API Management', 'gateway'],
        ['load-balancer', 'Load Balancer', 'balancer'],
        ['front-door', 'Front Door', 'globe'],
        ['dns', 'DNS', 'signpost'],
        ['service-bus', 'Service Bus', 'queue'],
        ['event-grid', 'Event Grid', 'topic'],
        ['event-hubs', 'Event Hubs', 'stream'],
        ['logic-apps', 'Logic Apps', 'workflow'],
        ['entra-id', 'Entra ID', 'key'],
        ['key-vault', 'Key Vault', 'lock'],
        ['firewall', 'Firewall', 'shield'],
        ['monitor', 'Monitor', 'monitor'],
        ['machine-learning', 'Machine Learning', 'ml'],
        ['synapse', 'Synapse Analytics', 'analytics'],
        ['ai-search', 'AI Search', 'search'],
    ]),
    library(
        'k8s',
        'Kubernetes',
        [
            ['cluster', 'Cluster', 'cluster'],
            ['node', 'Node', 'server'],
            ['namespace', 'Namespace', 'namespace'],
            ['pod', 'Pod', 'pod'],
            ['deployment', 'Deployment', 'deployment'],
            ['replicaset', 'ReplicaSet', 'replicas'],
            ['statefulset', 'StatefulSet', 'stateful'],
            ['daemonset', 'DaemonSet', 'daemon'],
            ['job', 'Job', 'job'],
            ['cronjob', 'CronJob', 'clock'],
            ['service', 'Service', 'service'],
            ['ingress', 'Ingress', 'ingress'],
            ['configmap', 'ConfigMap', 'document'],
            ['secret', 'Secret', 'lock'],
            ['pv', 'PersistentVolume', 'volume'],
            ['pvc', 'PersistentVolumeClaim', 'claim'],
            ['hpa', 'HorizontalPodAutoscaler', 'scale'],
            ['service-account', 'ServiceAccount', 'user'],
        ],
        CATEGORY_COLORS.kubernetes,
    ),
];

const BY_KEY = new Map(LIBRARIES.flatMap((lib) => lib.icons.map((icon) => [icon.key, icon] as const)));

export function libraryIcon(key: string): LibraryIcon | undefined {
    return BY_KEY.get(key);
}

/** The glyph's path data, falling back to a placeholder for keys this version of Myro doesn't know. */
export function glyphPath(key: string | undefined): string {
    return GLYPHS[(key && BY_KEY.get(key)?.glyph) || 'unknown'];
}

export function searchIcons(query: string): LibraryIcon[] {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);

    return LIBRARIES.flatMap((lib) =>
        lib.icons.filter((icon) => {
            const haystack = `${lib.name} ${icon.name} ${icon.key} ${icon.glyph}`.toLowerCase();

            return terms.every((term) => haystack.includes(term));
        }),
    );
}

export function iconShape(key: string, x: number, y: number, overrides: Partial<ShapeElement> = {}): ShapeElement {
    const icon = libraryIcon(key);

    return shape('icon', x, y, {
        icon: key,
        text: icon?.name ?? '',
        fill: icon?.color ?? CATEGORY_COLORS.general,
        stroke: icon?.color ?? CATEGORY_COLORS.general,
        fontSize: 13,
        ...overrides,
    });
}
