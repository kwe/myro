import { contrastText } from '../../lib/colors';
import { outsideLabel } from '../../lib/elements';
import { glyphPath } from '../../lib/shapeLibraries';
import type { ShapeElement } from '../../types';

interface Props {
    shape: ShapeElement;
    selected: boolean;
    editing: boolean;
    commentCount: number;
}

export function ShapeOutline({ shape }: { shape: ShapeElement }) {
    const { kind, w, h, fill, stroke } = shape;
    const common = { fill, stroke, strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' as const };

    switch (kind) {
        case 'rect':
            return <rect width={w} height={h} rx={3} {...common} />;
        case 'rounded':
            return <rect width={w} height={h} rx={Math.min(18, h / 2)} {...common} />;
        case 'ellipse':
            return <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} {...common} />;
        case 'diamond':
            return <polygon points={`${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`} {...common} />;
        case 'hexagon': {
            const inset = Math.min(w * 0.2, h * 0.5);
            return (
                <polygon
                    points={`${inset},0 ${w - inset},0 ${w},${h / 2} ${w - inset},${h} ${inset},${h} 0,${h / 2}`}
                    {...common}
                />
            );
        }
        case 'cylinder': {
            const ry = Math.min(14, h * 0.15);
            return (
                <g>
                    <path
                        d={`M 0 ${ry} A ${w / 2} ${ry} 0 0 1 ${w} ${ry} L ${w} ${h - ry} A ${w / 2} ${ry} 0 0 1 0 ${h - ry} Z`}
                        {...common}
                    />
                    <path d={`M 0 ${ry} A ${w / 2} ${ry} 0 0 0 ${w} ${ry}`} {...common} fill="none" />
                </g>
            );
        }
        case 'cloud':
            return (
                <path
                    d={`M ${w * 0.25} ${h * 0.85}
                        C ${w * 0.02} ${h * 0.85} ${w * 0.02} ${h * 0.45} ${w * 0.22} ${h * 0.45}
                        C ${w * 0.22} ${h * 0.12} ${w * 0.55} ${h * 0.05} ${w * 0.62} ${h * 0.3}
                        C ${w * 0.72} ${h * 0.15} ${w * 0.95} ${h * 0.25} ${w * 0.88} ${h * 0.5}
                        C ${w * 1.02} ${h * 0.55} ${w * 1.0} ${h * 0.85} ${w * 0.8} ${h * 0.85} Z`}
                    {...common}
                />
            );
        case 'person': {
            const r = Math.min(w, h) * 0.22;
            return (
                <g {...common}>
                    <circle cx={w / 2} cy={r + 1} r={r} />
                    <path
                        d={`M ${w * 0.1} ${h * 0.78} Q ${w * 0.1} ${r * 2 + 6} ${w / 2} ${r * 2 + 6} Q ${w * 0.9} ${r * 2 + 6} ${w * 0.9} ${h * 0.78} Z`}
                    />
                </g>
            );
        }
        case 'sticky':
            return (
                <rect width={w} height={h} rx={2} fill={fill} stroke="rgba(0,0,0,0.08)" filter="url(#sticky-shadow)" />
            );
        case 'frame':
            return (
                <rect
                    width={w}
                    height={h}
                    rx={10}
                    fill="rgba(148,163,184,0.06)"
                    stroke={stroke}
                    strokeWidth={1.5}
                    strokeDasharray="6 5"
                    vectorEffect="non-scaling-stroke"
                />
            );
        case 'text':
            return <rect width={w} height={h} fill="transparent" />;
        case 'icon': {
            const size = Math.min(w, h) * 0.62;
            return (
                <g>
                    <rect width={w} height={h} rx={Math.min(w, h) * 0.18} {...common} />
                    <path
                        d={glyphPath(shape.icon)}
                        transform={`translate(${(w - size) / 2} ${(h - size) / 2}) scale(${size / 24})`}
                        fill="none"
                        stroke={contrastText(fill, 3)}
                        strokeWidth={1.6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </g>
            );
        }
    }
}

export function ShapeView({ shape, selected, editing, commentCount }: Props) {
    const textBox = textArea(shape);

    return (
        <g
            transform={`translate(${shape.x} ${shape.y})`}
            data-id={shape.id}
            className="cursor-move"
            pointerEvents={shape.kind === 'frame' ? 'none' : undefined}
        >
            <ShapeOutline shape={shape} />

            {!editing && shape.text && (
                <foreignObject x={textBox.x} y={textBox.y} width={textBox.w} height={textBox.h} pointerEvents="none">
                    <div
                        className={`flex h-full w-full overflow-hidden leading-snug break-words whitespace-pre-wrap ${alignment(shape)}`}
                        style={{ fontSize: shape.fontSize, color: textColor(shape) }}
                    >
                        {shape.text}
                    </div>
                </foreignObject>
            )}

            {selected && (
                <rect
                    x={-4}
                    y={-4}
                    width={shape.w + 8}
                    height={shape.h + 8}
                    fill="none"
                    stroke="#6366f1"
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                />
            )}

            {commentCount > 0 && (
                <g transform={`translate(${shape.w - 6} -10)`} pointerEvents="none">
                    <circle r={10} fill="#6366f1" />
                    <text textAnchor="middle" dy="4" fontSize="11" fill="#fff" fontWeight="600">
                        {commentCount}
                    </text>
                </g>
            )}
        </g>
    );
}

export function textArea(shape: ShapeElement): { x: number; y: number; w: number; h: number } {
    switch (shape.kind) {
        case 'frame':
            return { x: 10, y: -26, w: Math.max(shape.w - 20, 40), h: 24 };
        case 'person':
        case 'icon':
            return outsideLabel(shape)!;
        case 'diamond':
            return { x: shape.w * 0.2, y: shape.h * 0.2, w: shape.w * 0.6, h: shape.h * 0.6 };
        case 'sticky':
            return { x: 12, y: 10, w: shape.w - 24, h: shape.h - 20 };
        case 'cylinder':
            return {
                x: 8,
                y: Math.min(14, shape.h * 0.15) * 2,
                w: shape.w - 16,
                h: shape.h - Math.min(14, shape.h * 0.15) * 3,
            };
        default:
            return { x: 8, y: 6, w: shape.w - 16, h: shape.h - 12 };
    }
}

function alignment(shape: ShapeElement): string {
    if (shape.kind === 'sticky') {
        return 'items-start justify-start text-left';
    }

    if (shape.kind === 'frame') {
        return 'items-end justify-start text-left font-semibold text-slate-600';
    }

    if (shape.kind === 'person' || shape.kind === 'icon') {
        return 'items-start justify-center text-center';
    }

    return 'items-center justify-center text-center';
}

// Text drawn beside the shape sits on the canvas, so only text inside it needs to contrast with the fill.
function textColor(shape: ShapeElement): string {
    const outside = ['person', 'icon', 'frame', 'text'].includes(shape.kind);

    return outside ? '#111827' : contrastText(shape.fill);
}
