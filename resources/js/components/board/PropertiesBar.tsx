import { PALETTE, STICKY_COLORS, STROKES, isConnector, isShape, nextZ } from '../../lib/elements';
import type { LayoutDirection } from '../../lib/layout';
import type { ArrowStyle, BoardElement, ConnectorElement, Routing, ShapeElement } from '../../types';
import { icons } from './icons';

interface Props {
    selection: BoardElement[];
    onChange: (updated: BoardElement[]) => void;
    onDelete: () => void;
    onDuplicate: () => void;
    onArrange: (direction: LayoutDirection) => void;
    /** Left out when the selection can't be grouped or ungrouped. */
    onGroup?: () => void;
    onUngroup?: () => void;
    onComment: () => void;
    canComment: boolean;
}

export function PropertiesBar({
    selection,
    onChange,
    onDelete,
    onDuplicate,
    onArrange,
    onGroup,
    onUngroup,
    onComment,
    canComment,
}: Props) {
    const shapes = selection.filter(isShape);
    const connectors = selection.filter(isConnector);
    const allSticky = shapes.length > 0 && shapes.every((s) => s.kind === 'sticky');
    const pinned = connectors.some((c) => c.fromPort || c.toPort);

    const updateShapes = (patch: (s: ShapeElement) => Partial<ShapeElement>) =>
        onChange(shapes.map((s) => ({ ...s, ...patch(s) })));
    const updateConnectors = (patch: Partial<ConnectorElement>) =>
        onChange(connectors.map((c) => ({ ...c, ...patch })));

    return (
        <div
            className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-slate-600 shadow-lg"
            onPointerDown={(event) => event.stopPropagation()}
        >
            {shapes.length > 0 && (
                <>
                    <Swatches
                        title="Fill"
                        colors={allSticky ? STICKY_COLORS : PALETTE}
                        value={shapes[0].fill}
                        onPick={(fill) => updateShapes(() => ({ fill }))}
                    />
                    {!allSticky && (
                        <>
                            <Divider />
                            <Swatches
                                title="Border"
                                colors={STROKES}
                                value={shapes[0].stroke}
                                onPick={(stroke) => updateShapes(() => ({ stroke }))}
                                ring
                            />
                        </>
                    )}
                    <Divider />
                    <button
                        type="button"
                        title="Smaller text"
                        className="rounded px-1.5 text-xs hover:bg-slate-100"
                        onClick={() => updateShapes((s) => ({ fontSize: Math.max(10, s.fontSize - 2) }))}
                    >
                        A−
                    </button>
                    <button
                        type="button"
                        title="Larger text"
                        className="rounded px-1.5 text-sm hover:bg-slate-100"
                        onClick={() => updateShapes((s) => ({ fontSize: Math.min(48, s.fontSize + 2) }))}
                    >
                        A+
                    </button>
                    <Divider />
                    <IconButton title="Bring to front" onClick={() => updateShapes(() => ({ z: nextZ() }))}>
                        {icons.front}
                    </IconButton>
                    <IconButton title="Send to back" onClick={() => updateShapes(() => ({ z: -nextZ() }))}>
                        {icons.back}
                    </IconButton>
                    {shapes.length >= 2 && (
                        <>
                            <Divider />
                            <IconButton title="Tidy up left to right (⇧L)" onClick={() => onArrange('right')}>
                                {icons.layoutRight}
                            </IconButton>
                            <IconButton title="Tidy up top to bottom" onClick={() => onArrange('down')}>
                                {icons.layoutDown}
                            </IconButton>
                        </>
                    )}
                </>
            )}

            {connectors.length > 0 && (
                <>
                    {shapes.length > 0 && <Divider />}
                    <Swatches
                        title="Line"
                        colors={STROKES}
                        value={connectors[0].stroke}
                        onPick={(stroke) => updateConnectors({ stroke })}
                        ring
                    />
                    <Divider />
                    <select
                        className="rounded border border-slate-200 bg-white px-1 py-0.5 text-xs"
                        value={connectors[0].arrow}
                        onChange={(event) => updateConnectors({ arrow: event.target.value as ArrowStyle })}
                    >
                        <option value="end">→ Arrow</option>
                        <option value="both">↔ Both</option>
                        <option value="none">— None</option>
                    </select>
                    <label className="flex items-center gap-1 text-xs">
                        <input
                            type="checkbox"
                            checked={connectors[0].dashed}
                            onChange={(event) => updateConnectors({ dashed: event.target.checked })}
                        />
                        Dashed
                    </label>
                    <select
                        title="Routing"
                        className="rounded border border-slate-200 bg-white px-1 py-0.5 text-xs"
                        value={connectors[0].routing}
                        onChange={(event) => updateConnectors({ routing: event.target.value as Routing })}
                    >
                        <option value="smart">Smart (avoids shapes)</option>
                        <option value="elbow">Elbow</option>
                        <option value="straight">Straight</option>
                    </select>
                    {pinned && (
                        <button
                            type="button"
                            title="Let the connector pick the best sides of its shapes again"
                            className="rounded px-1.5 text-xs hover:bg-slate-100"
                            onClick={() => updateConnectors({ fromPort: null, toPort: null })}
                        >
                            Unpin ends
                        </button>
                    )}
                </>
            )}

            <Divider />
            {onGroup && (
                <IconButton title="Group (⌘G)" onClick={onGroup}>
                    {icons.group}
                </IconButton>
            )}
            {onUngroup && (
                <IconButton title="Ungroup (⇧⌘G)" onClick={onUngroup}>
                    {icons.ungroup}
                </IconButton>
            )}
            <IconButton title="Duplicate (⌘D)" onClick={onDuplicate}>
                {icons.duplicate}
            </IconButton>
            {canComment && (
                <IconButton title="Comment" onClick={onComment}>
                    {icons.comment}
                </IconButton>
            )}
            <IconButton title="Delete (⌫)" onClick={onDelete}>
                {icons.trash}
            </IconButton>
        </div>
    );
}

function Swatches({
    title,
    colors,
    value,
    onPick,
    ring = false,
}: {
    title: string;
    colors: string[];
    value: string;
    onPick: (color: string) => void;
    ring?: boolean;
}) {
    return (
        <div className="flex items-center gap-1" title={title} role="group" aria-label={title}>
            {colors.map((color) => (
                <button
                    key={color}
                    type="button"
                    aria-label={`${title} ${color === 'transparent' ? 'none' : color}`}
                    aria-pressed={value === color}
                    onClick={() => onPick(color)}
                    className={`h-5 w-5 rounded-full border ${value === color ? 'ring-2 ring-indigo-500 ring-offset-1' : ''}`}
                    style={
                        ring
                            ? { borderColor: color, borderWidth: 3, background: '#fff' }
                            : { background: color, borderColor: '#d1d5db' }
                    }
                />
            ))}
        </div>
    );
}

function IconButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
    return (
        <button type="button" title={title} onClick={onClick} className="rounded-lg p-1.5 hover:bg-slate-100">
            {children}
        </button>
    );
}

function Divider() {
    return <span className="h-5 w-px bg-slate-200" />;
}
