import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { flushSync } from 'react-dom';

import { memberColor } from '../../lib/colors';
import {
    bounds,
    connector as newConnector,
    connectorsTouching,
    copiedZ,
    isConnector,
    isShape,
    layered,
    newId,
    nextZ,
    shape as newShape,
} from '../../lib/elements';
import { exportBoard, type ExportFormat } from '../../lib/exporting';
import { connectorPath, intersects, normalizeRect, type ConnectorPath, type Point } from '../../lib/geometry';
import {
    box,
    canGroup,
    canUngroup,
    group,
    regroupCopies,
    scaled,
    selectedGroup,
    ungroup,
    withGroups,
    type Box,
} from '../../lib/grouping';
import { autoLayout, type LayoutDirection } from '../../lib/layout';
import { PORTS, nearestPort, portPoint } from '../../lib/routing';
import type { RemoteCursor } from '../../lib/useBoardSync';
import type { UndoHistory } from '../../lib/useUndoHistory';
import { fitRect, MAX_ZOOM, MIN_ZOOM, visibleRect, type Viewport, type WorldRect } from '../../lib/viewing';
import type { BoardElement, ConnectorElement, Elements, Port, ShapeElement, ShapeKind } from '../../types';
import { iconShape } from '../../lib/shapeLibraries';
import { icons } from './icons';
import { ICON_DRAG_TYPE, LibraryPanel } from './LibraryPanel';
import { ImportDialog } from './ImportDialog';
import { PropertiesBar } from './PropertiesBar';
import { ShapeView, textArea } from './ShapeView';

export type Tool = 'select' | 'hand' | 'connector' | Exclude<ShapeKind, 'icon'>;

type Handle = 'nw' | 'ne' | 'sw' | 'se';

type Interaction =
    | { type: 'pan'; start: Point; origin: Viewport }
    | { type: 'move'; start: Point; originals: ShapeElement[]; moved: boolean }
    | { type: 'resize'; handle: Handle; start: Point; original: ShapeElement }
    | { type: 'resize-group'; handle: Handle; start: Point; originals: ShapeElement[]; from: Box }
    | { type: 'marquee'; start: Point; additive: boolean }
    | { type: 'connect'; from: string; fromPort: Port | null }
    | { type: 'reconnect'; connector: ConnectorElement; end: 'from' | 'to' };

type ConnectEnd = 'from' | 'to';

/** A connector being drawn or re-attached: one end is fixed, the other follows the pointer and snaps to ports. */
interface ConnectDraft {
    anchor: string;
    anchorPort: Port | null;
    pointer: Point;
    target: string | null;
    targetPort: Port | null;
}

const PORT_REACH = 24;

interface Props {
    /** Needed to import; left out on read-only pages that can't. */
    boardId?: number;
    boardName: string;
    elements: Elements;
    elementsRef: { current: Elements };
    change: (upserts: BoardElement[], deletes?: string[], persist?: boolean) => void;
    history: UndoHistory;
    cursors: Record<number, RemoteCursor>;
    moveCursor: (x: number, y: number) => void;
    commentCounts: Record<string, number>;
    selection: string[];
    onSelectionChange: (ids: string[]) => void;
    onComment?: () => void;
    readOnly?: boolean;
    /** A board area to show, e.g. the view of the person being followed or the current slide; animated over `duration` ms. */
    view?: { rect: WorldRect; padding: number; duration: number } | null;
    onViewChange?: (rect: WorldRect) => void;
    /** The person moved the view themselves: panned, scrolled or zoomed. */
    onNavigate?: () => void;
    presenting?: boolean;
    /** Dim everything outside this area, e.g. the frame being presented. */
    spotlight?: WorldRect | null;
}

const GRID = 10;
const snap = (value: number) => Math.round(value / GRID) * GRID;

const TOOLS: { tool: Tool; label: string; key: string }[] = [
    { tool: 'select', label: 'Select (V)', key: 'v' },
    { tool: 'hand', label: 'Pan (H)', key: 'h' },
    { tool: 'sticky', label: 'Sticky note (S)', key: 's' },
    { tool: 'text', label: 'Text (T)', key: 't' },
    { tool: 'rect', label: 'Rectangle (R)', key: 'r' },
    { tool: 'rounded', label: 'Service / rounded box (B)', key: 'b' },
    { tool: 'ellipse', label: 'Ellipse (O)', key: 'o' },
    { tool: 'diamond', label: 'Decision (D)', key: 'd' },
    { tool: 'hexagon', label: 'Gateway / hexagon (X)', key: 'x' },
    { tool: 'cylinder', label: 'Database (Y)', key: 'y' },
    { tool: 'cloud', label: 'Cloud (U)', key: 'u' },
    { tool: 'person', label: 'Actor (P)', key: 'p' },
    { tool: 'frame', label: 'Frame / group (F)', key: 'f' },
    { tool: 'connector', label: 'Connector (C)', key: 'c' },
];

const EXPORT_FORMATS: { format: ExportFormat; label: string }[] = [
    { format: 'png', label: 'PNG image' },
    { format: 'svg', label: 'SVG vector' },
    { format: 'pdf', label: 'PDF document' },
];

const MARKER_COLORS = [
    '#1f2937',
    '#4b5563',
    '#6366f1',
    '#0284c7',
    '#16a34a',
    '#ca8a04',
    '#ea580c',
    '#dc2626',
    '#9333ea',
    '#9ca3af',
];

export function Editor({
    boardId,
    boardName,
    elements,
    elementsRef,
    change,
    history,
    cursors,
    moveCursor,
    commentCounts,
    selection,
    onSelectionChange,
    onComment,
    readOnly = false,
    view = null,
    onViewChange,
    onNavigate,
    presenting = false,
    spotlight = null,
}: Props) {
    const svgRef = useRef<SVGSVGElement>(null);
    const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
    const viewportRef = useRef(viewport);
    const [size, setSize] = useState({ width: 0, height: 0 });
    const animation = useRef<number | undefined>(undefined);
    const onNavigateRef = useRef(onNavigate);
    const onViewChangeRef = useRef(onViewChange);
    const [tool, setTool] = useState<Tool>('select');
    const [libraryOpen, setLibraryOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [draft, setDraft] = useState('');
    const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
    const [connectDraft, setConnectDraft] = useState<ConnectDraft | null>(null);
    const interaction = useRef<Interaction | null>(null);
    const spaceDown = useRef(false);
    const clipboard = useRef<BoardElement[]>([]);
    const [exportOpen, setExportOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

    viewportRef.current = viewport;
    onNavigateRef.current = onNavigate;
    onViewChangeRef.current = onViewChange;

    const selected = useMemo(() => new Set(selection), [selection]);
    const layers = useMemo(() => layered(elements), [elements]);
    const paths = useMemo(
        () => new Map(layers.connectors.map((c) => [c.id, connectorPath(c, elements)])),
        [layers, elements],
    );
    const selectedElements = selection.map((id) => elements[id]).filter((e): e is BoardElement => Boolean(e));
    const activeGroup = selectedGroup(elements, selection);
    const groupBox = activeGroup ? box(selectedElements.filter(isShape)) : null;

    const toWorld = useCallback((clientX: number, clientY: number): Point => {
        const rect = svgRef.current?.getBoundingClientRect();
        const { x, y, zoom } = viewportRef.current;

        return { x: (clientX - (rect?.left ?? 0) - x) / zoom, y: (clientY - (rect?.top ?? 0) - y) / zoom };
    }, []);

    const { record, commit, undo, redo, canUndo, canRedo } = history;

    const deleteSelection = useCallback(() => {
        if (selection.length === 0) {
            return;
        }

        const ids = new Set(selection);
        const attached = connectorsTouching(elementsRef.current, ids).map((c) => c.id);

        commit(
            [],
            [...new Set([...selection, ...attached])].filter((id) => elementsRef.current[id]),
        );
        onSelectionChange([]);
    }, [commit, elementsRef, onSelectionChange, selection]);

    const duplicate = useCallback(
        (source: BoardElement[], offset = 20) => {
            const idMap = new Map<string, string>();
            const copies: BoardElement[] = [];
            const zs = copiedZ(source);

            source.filter(isShape).forEach((s) => {
                const id = newId();
                idMap.set(s.id, id);
                copies.push({ ...s, id, x: s.x + offset, y: s.y + offset, z: zs.get(s.id)! });
            });
            source.filter(isConnector).forEach((c) => {
                const from = idMap.get(c.from);
                const to = idMap.get(c.to);

                if (from && to) {
                    copies.push({ ...c, id: newId(), from, to, z: zs.get(c.id)! });
                }
            });

            if (copies.length > 0) {
                commit(regroupCopies(copies));
                onSelectionChange(copies.map((c) => c.id));
            }
        },
        [commit, onSelectionChange],
    );

    const groupSelection = useCallback(() => {
        const grouped = group(elementsRef.current, selection);

        if (grouped.length > 0) {
            commit(grouped);
            onSelectionChange(grouped.map((element) => element.id));
        }
    }, [commit, elementsRef, onSelectionChange, selection]);

    const ungroupSelection = useCallback(() => {
        const loose = ungroup(elementsRef.current, selection);

        if (loose.length > 0) {
            commit(loose);
            onSelectionChange(loose.map((element) => element.id));
        }
    }, [commit, elementsRef, onSelectionChange, selection]);

    const fitTo = useCallback((box: { x: number; y: number; w: number; h: number } | null) => {
        const rect = svgRef.current?.getBoundingClientRect();

        if (!box || !rect) {
            setViewport({ x: (rect?.width ?? 0) / 2 - 200, y: 120, zoom: 1 });
            return;
        }

        const padding = 80;
        const zoom = Math.min(
            1.25,
            Math.max(0.2, Math.min((rect.width - padding * 2) / box.w, (rect.height - padding * 2) / box.h)),
        );

        setViewport({
            zoom,
            x: rect.width / 2 - (box.x + box.w / 2) * zoom,
            y: rect.height / 2 - (box.y + box.h / 2) * zoom,
        });
    }, []);

    const fitToContent = useCallback(
        () => fitTo(bounds(Object.values(elementsRef.current).filter(isShape))),
        [elementsRef, fitTo],
    );

    const navigated = useCallback(() => {
        cancelAnimationFrame(animation.current ?? 0);
        onNavigateRef.current?.();
    }, []);

    const animateTo = useCallback((target: Viewport, duration: number) => {
        cancelAnimationFrame(animation.current ?? 0);

        const from = viewportRef.current;
        const start = performance.now();

        const step = (now: number) => {
            const t = duration > 0 ? Math.min(1, (now - start) / duration) : 1;
            const eased = 1 - (1 - t) ** 3;
            const zoom = from.zoom * (target.zoom / from.zoom) ** eased;
            // Interpolate the world point at the screen's center so the zoom doesn't swing sideways mid-flight.
            const rect = svgRef.current?.getBoundingClientRect();
            const cx = (rect?.width ?? 0) / 2;
            const cy = (rect?.height ?? 0) / 2;
            const fromCenter = { x: (cx - from.x) / from.zoom, y: (cy - from.y) / from.zoom };
            const toCenter = { x: (cx - target.x) / target.zoom, y: (cy - target.y) / target.zoom };
            const center = {
                x: fromCenter.x + (toCenter.x - fromCenter.x) * eased,
                y: fromCenter.y + (toCenter.y - fromCenter.y) * eased,
            };

            setViewport(t === 1 ? target : { zoom, x: cx - center.x * zoom, y: cy - center.y * zoom });

            if (t < 1) {
                animation.current = requestAnimationFrame(step);
            }
        };

        animation.current = requestAnimationFrame(step);
    }, []);

    useEffect(() => {
        const svg = svgRef.current;

        if (!svg) {
            return;
        }

        const observer = new ResizeObserver(([entry]) => {
            setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
        });
        observer.observe(svg);

        return () => {
            observer.disconnect();
            cancelAnimationFrame(animation.current ?? 0);
        };
    }, []);

    const { x: viewX, y: viewY, w: viewW, h: viewH } = view?.rect ?? { x: 0, y: 0, w: 0, h: 0 };
    const viewPadding = view?.padding ?? 0;
    const viewDuration = view?.duration ?? 0;
    const hasView = view !== null;

    useEffect(() => {
        if (hasView && size.width > 0) {
            const rect = { x: viewX, y: viewY, w: viewW, h: viewH };
            animateTo(fitRect(rect, size.width, size.height, viewPadding), viewDuration);
        }
    }, [hasView, viewX, viewY, viewW, viewH, viewPadding, viewDuration, size, animateTo]);

    useEffect(() => {
        if (size.width > 0) {
            onViewChangeRef.current?.(visibleRect(viewport, size.width, size.height));
        }
    }, [viewport, size]);

    /** Tidies the selected shapes, or the whole board when nothing is selected. */
    const arrange = useCallback(
        (direction: LayoutDirection) => {
            const chosen = selection.filter((id) => isShape(elementsRef.current[id]));

            if (selection.length > 0 && chosen.length < 2) {
                return;
            }

            const moved = autoLayout(elementsRef.current, chosen.length > 0 ? chosen : null, direction);

            if (moved.length > 0) {
                commit(moved);
            }
        },
        [commit, elementsRef, selection],
    );

    const zoomBy = useCallback((factor: number, anchor?: Point) => {
        setViewport((vp) => {
            const rect = svgRef.current?.getBoundingClientRect();
            const point = anchor ?? { x: (rect?.width ?? 0) / 2, y: (rect?.height ?? 0) / 2 };
            // A followed view can sit below MIN_ZOOM; zooming in from there shouldn't jump.
            const zoom = Math.min(MAX_ZOOM, Math.max(Math.min(MIN_ZOOM, vp.zoom), vp.zoom * factor));
            const scale = zoom / vp.zoom;

            return { zoom, x: point.x - (point.x - vp.x) * scale, y: point.y - (point.y - vp.y) * scale };
        });
    }, []);

    useEffect(() => {
        fitToContent();
    }, [fitToContent]);

    useEffect(() => {
        const svg = svgRef.current;

        if (!svg) {
            return;
        }

        const onWheel = (event: WheelEvent) => {
            event.preventDefault();
            navigated();

            if (event.ctrlKey || event.metaKey) {
                const rect = svg.getBoundingClientRect();
                zoomBy(Math.exp(-event.deltaY * 0.01), { x: event.clientX - rect.left, y: event.clientY - rect.top });
            } else {
                setViewport((vp) => ({ ...vp, x: vp.x - event.deltaX, y: vp.y - event.deltaY }));
            }
        };

        svg.addEventListener('wheel', onWheel, { passive: false });

        return () => svg.removeEventListener('wheel', onWheel);
    }, [zoomBy, navigated]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement;

            if (
                presenting ||
                editingId ||
                target.closest('input, textarea, select, [contenteditable], [role="dialog"]')
            ) {
                return;
            }

            // Leave Space and Enter to activate a focused button, such as a library tile.
            if ((event.key === ' ' || event.key === 'Enter') && target.closest('button')) {
                return;
            }

            const mod = event.metaKey || event.ctrlKey;
            const key = event.key.toLowerCase();

            if (readOnly && event.key !== 'Escape' && !(event.key === ' ' || (!mod && (key === 'v' || key === 'h')))) {
                return;
            }

            if (event.key === ' ') {
                spaceDown.current = true;
                event.preventDefault();
                return;
            }

            if (mod && key === 'z') {
                event.preventDefault();
                if (event.shiftKey) {
                    redo();
                } else {
                    undo();
                }
                return;
            }

            if (mod && key === 'y') {
                event.preventDefault();
                redo();
                return;
            }

            if (mod && key === 'd') {
                event.preventDefault();
                duplicate(selectedElements);
                return;
            }

            if (mod && key === 'g') {
                event.preventDefault();
                if (event.shiftKey) {
                    ungroupSelection();
                } else {
                    groupSelection();
                }
                return;
            }

            if (mod && key === 'c') {
                clipboard.current = selectedElements;
                return;
            }

            if (mod && key === 'v') {
                duplicate(clipboard.current, 40);
                return;
            }

            if (mod && key === 'a') {
                event.preventDefault();
                onSelectionChange(Object.keys(elementsRef.current));
                return;
            }

            if (event.key === 'Delete' || event.key === 'Backspace') {
                event.preventDefault();
                deleteSelection();
                return;
            }

            if (event.key === 'Escape') {
                setMenu(null);
                onSelectionChange([]);
                setTool('select');
                return;
            }

            if (event.key === 'Enter' && selection.length === 1) {
                event.preventDefault();
                startEditing(selection[0]);
                return;
            }

            if (event.key.startsWith('Arrow') && selection.length > 0) {
                event.preventDefault();
                const step = event.shiftKey ? GRID * 5 : GRID;
                const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
                const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
                const shapes = movableShapes(selection);

                if (shapes.length > 0) {
                    commit(shapes.map((s) => ({ ...s, x: s.x + dx, y: s.y + dy })));
                }

                return;
            }

            if (!mod && event.shiftKey && key === 'l') {
                arrange('right');
                return;
            }

            if (!mod && !event.shiftKey && key === 'l') {
                setLibraryOpen((open) => !open);
                return;
            }

            if (!mod) {
                const match = TOOLS.find((t) => t.key === key);

                if (match) {
                    setTool(match.tool);
                }
            }
        };

        const onKeyUp = (event: KeyboardEvent) => {
            if (event.key === ' ') {
                spaceDown.current = false;
            }
        };

        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);

        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
        };
    });

    function startEditing(id: string) {
        const element = elementsRef.current[id];

        if (!element) {
            return;
        }

        // Render the editor right away so fast typists don't lose their first keystrokes...
        flushSync(() => {
            setEditingId(id);
            setDraft(element.type === 'shape' ? element.text : element.label);
        });
    }

    function finishEditing() {
        const element = editingId ? elementsRef.current[editingId] : undefined;

        if (element?.type === 'shape' && element.text !== draft) {
            commit([{ ...element, text: draft }]);
        } else if (element?.type === 'connector' && element.label !== draft) {
            commit([{ ...element, label: draft }]);
        }

        setEditingId(null);
    }

    function hitElement(target: EventTarget | null): {
        id?: string;
        handle?: Handle;
        connectFrom?: string;
        connectPort?: Port;
        connectorEnd?: ConnectEnd;
    } {
        const node = target as Element | null;
        const handle = node?.closest('[data-handle]');
        const connect = node?.closest('[data-connect-from]');
        const end = node?.closest('[data-connector-end]');
        const element = node?.closest('[data-id]');

        return {
            handle: (handle?.getAttribute('data-handle') as Handle | null) ?? undefined,
            connectFrom: connect?.getAttribute('data-connect-from') ?? undefined,
            connectPort: (connect?.getAttribute('data-connect-port') as Port | null) ?? undefined,
            connectorEnd: (end?.getAttribute('data-connector-end') as ConnectEnd | null) ?? undefined,
            id: element?.getAttribute('data-id') ?? undefined,
        };
    }

    /** Where a dragged connector end would land: the shape under the pointer and, if close enough, one of its ports. */
    function dropTarget(event: { clientX: number; clientY: number }, world: Point, except: string) {
        const reach = PORT_REACH / viewportRef.current.zoom;
        const target = shapeAt(event.clientX, event.clientY, except);
        const shape = target ? elementsRef.current[target] : undefined;

        if (isShape(shape)) {
            return { target, targetPort: nearestPort(shape, world, reach) };
        }

        // Ports sit on the outline, so half of each port's snap area lies outside the painted shape.
        const nearby = Object.values(elementsRef.current)
            .filter(isShape)
            .filter((s) => s.id !== except && s.kind !== 'frame')
            .sort((a, b) => b.z - a.z)
            .find((s) => nearestPort(s, world, reach));

        return nearby
            ? { target: nearby.id, targetPort: nearestPort(nearby, world, reach) }
            : { target: null, targetPort: null };
    }

    function shapeAt(clientX: number, clientY: number, except?: string): string | null {
        const nodes = document.elementsFromPoint(clientX, clientY);

        for (const node of nodes) {
            const id = node.closest('[data-id]')?.getAttribute('data-id');

            if (id && id !== except && isShape(elementsRef.current[id])) {
                return id;
            }
        }

        return null;
    }

    function onPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
        setMenu(null);

        if (editingId) {
            finishEditing();
        }

        if (event.button === 2) {
            return;
        }

        const world = toWorld(event.clientX, event.clientY);
        const hit = hitElement(event.target);

        svgRef.current?.setPointerCapture(event.pointerId);

        if (event.button === 1 || tool === 'hand' || spaceDown.current || presenting) {
            navigated();
            interaction.current = {
                type: 'pan',
                start: { x: event.clientX, y: event.clientY },
                origin: viewportRef.current,
            };
            return;
        }

        if (tool !== 'select' && tool !== 'connector') {
            const created = newShape(tool, 0, 0);
            const placed = { ...created, x: snap(world.x - created.w / 2), y: snap(world.y - created.h / 2) };

            commit([placed]);
            onSelectionChange([placed.id]);
            setTool('select');

            if (tool === 'sticky' || tool === 'text') {
                setEditingId(placed.id);
                setDraft('');
            }

            return;
        }

        const selectedConnector = selection.length === 1 ? elementsRef.current[selection[0]] : undefined;

        if (!readOnly && hit.connectorEnd && isConnector(selectedConnector)) {
            const end = hit.connectorEnd;
            const fixed = end === 'from' ? 'to' : 'from';
            interaction.current = { type: 'reconnect', connector: selectedConnector, end };
            setConnectDraft({
                anchor: selectedConnector[fixed],
                anchorPort: (fixed === 'from' ? selectedConnector.fromPort : selectedConnector.toPort) ?? null,
                pointer: world,
                target: null,
                targetPort: null,
            });
            return;
        }

        if (
            !readOnly &&
            (hit.connectFrom || (tool === 'connector' && hit.id && isShape(elementsRef.current[hit.id])))
        ) {
            const from = hit.connectFrom ?? hit.id!;
            const fromPort = hit.connectPort ?? null;
            interaction.current = { type: 'connect', from, fromPort };
            setConnectDraft({ anchor: from, anchorPort: fromPort, pointer: world, target: null, targetPort: null });
            return;
        }

        if (!readOnly && hit.handle && selection.length === 1 && isShape(elementsRef.current[selection[0]])) {
            interaction.current = {
                type: 'resize',
                handle: hit.handle,
                start: world,
                original: elementsRef.current[selection[0]] as ShapeElement,
            };
            return;
        }

        if (!readOnly && hit.handle && activeGroup && groupBox) {
            interaction.current = {
                type: 'resize-group',
                handle: hit.handle,
                start: world,
                originals: selectedElements.filter(isShape),
                from: groupBox,
            };
            return;
        }

        if (hit.id && elementsRef.current[hit.id]) {
            // Alt-click picks one member out of a group, e.g. to restyle it.
            const picked = event.altKey ? [hit.id] : withGroups(elementsRef.current, [hit.id]);
            const isPicked = picked.every((id) => selected.has(id));
            let next = selection;

            if (event.shiftKey) {
                next = isPicked
                    ? selection.filter((s) => !picked.includes(s))
                    : [...new Set([...selection, ...picked])];
            } else if (event.altKey || !isPicked) {
                next = picked;
            }

            onSelectionChange(next);

            const moving = movableShapes(next);

            if (moving.length > 0 && !readOnly) {
                interaction.current = { type: 'move', start: world, originals: moving, moved: false };
            }

            return;
        }

        if (!event.shiftKey) {
            onSelectionChange([]);
        }

        interaction.current = { type: 'marquee', start: world, additive: event.shiftKey };
    }

    /** Shapes that move together: the selection, plus anything sitting inside a selected frame... */
    function movableShapes(ids: string[]): ShapeElement[] {
        const current = elementsRef.current;
        const chosen = new Map<string, ShapeElement>();

        ids.forEach((id) => {
            const element = current[id];

            if (!isShape(element)) {
                return;
            }

            chosen.set(id, element);

            if (element.kind === 'frame') {
                Object.values(current).forEach((other) => {
                    if (
                        isShape(other) &&
                        other.id !== id &&
                        other.x >= element.x &&
                        other.y >= element.y &&
                        other.x + other.w <= element.x + element.w &&
                        other.y + other.h <= element.y + element.h
                    ) {
                        chosen.set(other.id, other);
                    }
                });
            }
        });

        return [...chosen.values()];
    }

    function onPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
        const world = toWorld(event.clientX, event.clientY);
        moveCursor(world.x, world.y);

        const current = interaction.current;

        if (!current) {
            return;
        }

        switch (current.type) {
            case 'pan':
                setViewport({
                    ...current.origin,
                    x: current.origin.x + event.clientX - current.start.x,
                    y: current.origin.y + event.clientY - current.start.y,
                });
                break;
            case 'move': {
                const dx = snap(world.x - current.start.x);
                const dy = snap(world.y - current.start.y);

                if (dx !== 0 || dy !== 0 || current.moved) {
                    current.moved = true;
                    change(
                        current.originals.map((s) => ({ ...s, x: s.x + dx, y: s.y + dy })),
                        [],
                        false,
                    );
                }
                break;
            }
            case 'resize':
                change(
                    [resized(current.original, current.handle, world.x - current.start.x, world.y - current.start.y)],
                    [],
                    false,
                );
                break;
            case 'resize-group':
                change(resizedGroup(current, world), [], false);
                break;
            case 'marquee':
                setMarquee(normalizeRect(current.start, world));
                break;
            case 'connect':
            case 'reconnect':
                setConnectDraft(
                    (draft) => draft && { ...draft, pointer: world, ...dropTarget(event, world, draft.anchor) },
                );
                break;
        }
    }

    function onPointerUp(event: ReactPointerEvent<SVGSVGElement>) {
        const current = interaction.current;
        const world = toWorld(event.clientX, event.clientY);

        interaction.current = null;
        svgRef.current?.releasePointerCapture(event.pointerId);

        if (!current) {
            return;
        }

        if (current.type === 'move' && current.moved) {
            const dx = snap(world.x - current.start.x);
            const dy = snap(world.y - current.start.y);
            const before = Object.fromEntries(current.originals.map((s) => [s.id, s]));
            const moved = current.originals.map((s) => ({ ...s, x: s.x + dx, y: s.y + dy }));

            record(before, Object.fromEntries(moved.map((s) => [s.id, s])));
            change(moved);
        }

        if (current.type === 'resize') {
            const result = resized(
                current.original,
                current.handle,
                world.x - current.start.x,
                world.y - current.start.y,
            );

            record({ [result.id]: current.original }, { [result.id]: result });
            change([result]);
        }

        if (current.type === 'resize-group') {
            const result = resizedGroup(current, world);

            record(
                Object.fromEntries(current.originals.map((s) => [s.id, s])),
                Object.fromEntries(result.map((s) => [s.id, s])),
            );
            change(result);
        }

        if (current.type === 'marquee') {
            const rect = normalizeRect(current.start, world);

            if (rect.w > 3 || rect.h > 3) {
                const hits = Object.values(elementsRef.current)
                    .filter(isShape)
                    .filter(
                        (s) =>
                            intersects(s, rect) &&
                            (s.kind !== 'frame' ||
                                (s.x >= rect.x &&
                                    s.y >= rect.y &&
                                    s.x + s.w <= rect.x + rect.w &&
                                    s.y + s.h <= rect.y + rect.h)),
                    )
                    .map((s) => s.id);

                const picked = withGroups(elementsRef.current, hits);
                onSelectionChange(current.additive ? [...new Set([...selection, ...picked])] : picked);
            }

            setMarquee(null);
        }

        if (current.type === 'reconnect') {
            const { connector, end } = current;
            const fixed = end === 'from' ? connector.to : connector.from;
            const { target, targetPort } = dropTarget(event, world, fixed);

            if (target) {
                commit([
                    end === 'from'
                        ? { ...connector, from: target, fromPort: targetPort }
                        : { ...connector, to: target, toPort: targetPort },
                ]);
            }

            setConnectDraft(null);
        }

        if (current.type === 'connect') {
            const { target, targetPort } = dropTarget(event, world, current.from);

            if (target) {
                const created = newConnector(current.from, target, { fromPort: current.fromPort, toPort: targetPort });
                commit([created]);
                onSelectionChange([created.id]);
            } else if (tool !== 'connector') {
                const from = elementsRef.current[current.from];

                if (isShape(from) && from.kind !== 'frame' && from.kind !== 'text') {
                    const placed = {
                        ...from,
                        id: newId(),
                        text: '',
                        z: nextZ(),
                        x: snap(world.x - from.w / 2),
                        y: snap(world.y - from.h / 2),
                    };
                    const created = newConnector(from.id, placed.id, { fromPort: current.fromPort });
                    commit([placed, created]);
                    onSelectionChange([placed.id]);
                }
            }

            setConnectDraft(null);
        }
    }

    function onContextMenu(event: React.MouseEvent<SVGSVGElement>) {
        event.preventDefault();

        if (readOnly || presenting) {
            return;
        }

        const hitId = document
            .elementsFromPoint(event.clientX, event.clientY)
            .map((node) => node.closest('[data-id]')?.getAttribute('data-id'))
            .find((id) => id && elementsRef.current[id]);

        if (!hitId) {
            setMenu(null);
            return;
        }

        if (!selected.has(hitId)) {
            onSelectionChange(withGroups(elementsRef.current, [hitId]));
        }

        const rect = svgRef.current?.getBoundingClientRect();
        setMenu({ x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) });
    }

    function onMouseDown(event: React.MouseEvent<SVGSVGElement>) {
        // Placing a note opens its editor on pointerdown; the mousedown that follows would blur and close it...
        if (editingId) {
            event.preventDefault();
        }
    }

    function onDoubleClick(event: React.MouseEvent<SVGSVGElement>) {
        if (presenting || readOnly) {
            return;
        }

        // Pointer capture retargets the dblclick to the svg, so look up what is under the pointer instead...
        const hitId = document
            .elementsFromPoint(event.clientX, event.clientY)
            .map((node) => node.closest('[data-id]')?.getAttribute('data-id'))
            .find((id) => id && elementsRef.current[id]);

        if (hitId) {
            startEditing(hitId);
            return;
        }

        const world = toWorld(event.clientX, event.clientY);
        const sticky = newShape('sticky', 0, 0);
        const placed = { ...sticky, x: snap(world.x - sticky.w / 2), y: snap(world.y - sticky.h / 2) };

        commit([placed]);
        onSelectionChange([placed.id]);
        flushSync(() => {
            setEditingId(placed.id);
            setDraft('');
        });
    }

    function placeIcon(key: string, at?: Point) {
        const rect = svgRef.current?.getBoundingClientRect();
        const target =
            at ?? toWorld((rect?.left ?? 0) + (rect?.width ?? 0) / 2, (rect?.top ?? 0) + (rect?.height ?? 0) / 2);
        const created = iconShape(key, 0, 0);
        const placed = { ...created, x: snap(target.x - created.w / 2), y: snap(target.y - created.h / 2) };

        commit([placed]);
        onSelectionChange([placed.id]);
        setTool('select');
    }

    function onDrop(event: React.DragEvent<SVGSVGElement>) {
        const key = event.dataTransfer.getData(ICON_DRAG_TYPE);

        if (key) {
            event.preventDefault();
            placeIcon(key, toWorld(event.clientX, event.clientY));
        }
    }

    async function exportAs(format: ExportFormat) {
        const box = bounds(Object.values(elementsRef.current).filter(isShape));
        setExportOpen(false);

        if (svgRef.current && box) {
            await exportBoard(svgRef.current, box, format, boardName);
        }
    }

    /** Adds an imported diagram beside what's already on the board, with fresh IDs, as one undoable change. */
    function placeImported(imported: Elements) {
        const list = Object.values(imported).sort((a, b) => a.z - b.z);
        const box = bounds(list.filter(isShape));
        const existing = bounds(Object.values(elementsRef.current).filter(isShape));
        const rect = svgRef.current?.getBoundingClientRect();

        if (!box || !rect) {
            return;
        }

        const middle = toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
        const target = existing
            ? { x: existing.x + existing.w + 160, y: existing.y }
            : { x: middle.x - box.w / 2, y: middle.y - box.h / 2 };
        const dx = snap(target.x - box.x);
        const dy = snap(target.y - box.y);
        const ids = new Map(list.map((element) => [element.id, newId()]));
        const placed = list.map((element): BoardElement => {
            const id = ids.get(element.id) as string;

            return element.type === 'shape'
                ? { ...element, id, x: element.x + dx, y: element.y + dy, z: nextZ() }
                : { ...element, id, from: ids.get(element.from) ?? '', to: ids.get(element.to) ?? '', z: nextZ() };
        });

        commit(placed);
        onSelectionChange(placed.map((element) => element.id));
        setImportOpen(false);
        fitTo({ x: box.x + dx, y: box.y + dy, w: box.w, h: box.h });
    }

    const editing = editingId ? elements[editingId] : undefined;
    const single = selection.length === 1 ? elements[selection[0]] : undefined;
    const singleShape = isShape(single) ? single : undefined;
    const cursorClass =
        tool === 'hand' || presenting ? 'cursor-grab' : tool === 'select' ? 'cursor-default' : 'cursor-crosshair';

    const frameView = (frame: ShapeElement) => (
        <g key={frame.id}>
            <ShapeView
                shape={frame}
                selected={selected.has(frame.id)}
                editing={editingId === frame.id}
                commentCount={commentCounts[frame.id] ?? 0}
            />
            <g data-id={frame.id} transform={`translate(${frame.x} ${frame.y})`} className="cursor-move">
                <rect
                    width={frame.w}
                    height={frame.h}
                    rx={10}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    pointerEvents="stroke"
                />
                <rect x={0} y={-28} width={Math.max(frame.w * 0.6, 80)} height={26} fill="transparent" />
            </g>
        </g>
    );

    return (
        <div className="relative h-full w-full overflow-hidden bg-slate-50">
            <svg
                ref={svgRef}
                className={`h-full w-full touch-none select-none ${cursorClass}`}
                onPointerDown={onPointerDown}
                onMouseDown={onMouseDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onDoubleClick={onDoubleClick}
                onContextMenu={onContextMenu}
                onDragOver={(event) => {
                    if (event.dataTransfer.types.includes(ICON_DRAG_TYPE)) {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'copy';
                    }
                }}
                onDrop={onDrop}
            >
                <defs>
                    <pattern
                        id="grid"
                        width={20 * viewport.zoom}
                        height={20 * viewport.zoom}
                        patternUnits="userSpaceOnUse"
                        x={viewport.x}
                        y={viewport.y}
                    >
                        <circle cx={1} cy={1} r={1} fill="#cbd5e1" />
                    </pattern>
                    <filter id="sticky-shadow" x="-10%" y="-10%" width="130%" height="140%">
                        <feDropShadow dx="0" dy="2" stdDeviation="3" floodOpacity="0.15" />
                    </filter>
                    {MARKER_COLORS.map((color) => (
                        <g key={color}>
                            <marker
                                id={`arrow-end-${color.slice(1)}`}
                                viewBox="0 0 10 10"
                                refX="9"
                                refY="5"
                                markerWidth="8"
                                markerHeight="8"
                                orient="auto"
                            >
                                <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
                            </marker>
                            <marker
                                id={`arrow-start-${color.slice(1)}`}
                                viewBox="0 0 10 10"
                                refX="1"
                                refY="5"
                                markerWidth="8"
                                markerHeight="8"
                                orient="auto"
                            >
                                <path d="M 10 0 L 0 5 L 10 10 z" fill={color} />
                            </marker>
                        </g>
                    ))}
                </defs>

                <rect width="100%" height="100%" fill="url(#grid)" data-export="skip" />

                <g data-layer="content" transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`}>
                    {layers.back.map((s) =>
                        s.kind === 'frame' ? (
                            frameView(s)
                        ) : (
                            <ShapeView
                                key={s.id}
                                shape={s}
                                selected={selected.has(s.id)}
                                editing={editingId === s.id}
                                commentCount={commentCounts[s.id] ?? 0}
                            />
                        ),
                    )}

                    {layers.frames.map(frameView)}

                    {layers.connectors.map((c) => (
                        <ConnectorView
                            key={c.id}
                            connector={c}
                            path={paths.get(c.id) ?? null}
                            selected={selected.has(c.id)}
                            editing={editingId === c.id}
                            commentCount={commentCounts[c.id] ?? 0}
                        />
                    ))}

                    {layers.shapes.map((s) => (
                        <ShapeView
                            key={s.id}
                            shape={s}
                            selected={selected.has(s.id)}
                            editing={editingId === s.id}
                            commentCount={commentCounts[s.id] ?? 0}
                        />
                    ))}

                    {connectDraft && <DraftConnector elements={elements} draft={connectDraft} zoom={viewport.zoom} />}

                    {isConnector(single) && !editingId && !readOnly && !connectDraft && paths.get(single.id) && (
                        <ConnectorEnds path={paths.get(single.id)!} zoom={viewport.zoom} />
                    )}

                    {groupBox && !editingId && (
                        <GroupOutline box={groupBox} zoom={viewport.zoom} resizable={!readOnly} />
                    )}

                    {singleShape && !editingId && !readOnly && (
                        <SelectionHandles
                            shape={singleShape}
                            zoom={viewport.zoom}
                            showConnect={singleShape.kind !== 'frame'}
                        />
                    )}

                    {marquee && (
                        <rect
                            {...{ x: marquee.x, y: marquee.y, width: marquee.w, height: marquee.h }}
                            fill="rgba(99,102,241,0.08)"
                            stroke="#6366f1"
                            strokeWidth={1}
                            vectorEffect="non-scaling-stroke"
                            data-export="skip"
                        />
                    )}

                    {spotlight && (
                        <path
                            d={`M-100000 -100000H100000V100000H-100000Z M${spotlight.x} ${spotlight.y}v${spotlight.h}h${spotlight.w}v${-spotlight.h}Z`}
                            fill="rgba(15,23,42,0.55)"
                            fillRule="evenodd"
                            pointerEvents="none"
                            data-export="skip"
                        />
                    )}

                    {Object.values(cursors).map((cursor) => (
                        <g
                            key={cursor.client}
                            transform={`translate(${cursor.x} ${cursor.y}) scale(${1 / viewport.zoom})`}
                            pointerEvents="none"
                            data-export="skip"
                            className="transition-transform duration-75"
                        >
                            <path
                                d="M0 0 L0 16 L4.5 12 L8 19 L10.5 18 L7 11 L13 11 Z"
                                fill={memberColor(cursor.id)}
                                stroke="#fff"
                                strokeWidth={1.2}
                            />
                            <foreignObject x={12} y={16} width={160} height={24}>
                                <span
                                    className="rounded px-1.5 py-0.5 text-[11px] font-medium text-white"
                                    style={{ background: memberColor(cursor.id) }}
                                >
                                    {cursor.name}
                                </span>
                            </foreignObject>
                        </g>
                    ))}
                </g>
            </svg>

            {editing && (
                <TextEditor
                    element={editing}
                    path={editing.type === 'connector' ? (paths.get(editing.id) ?? null) : null}
                    viewport={viewport}
                    value={draft}
                    onChange={setDraft}
                    onDone={finishEditing}
                />
            )}

            <div
                className="absolute top-1/2 left-3 flex -translate-y-1/2 flex-col gap-0.5 rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
                style={presenting ? { display: 'none' } : undefined}
            >
                {TOOLS.filter(({ tool: t }) => !readOnly || t === 'select' || t === 'hand').map(
                    ({ tool: t, label }) => (
                        <button
                            key={t}
                            type="button"
                            title={label}
                            onClick={() => setTool(t)}
                            className={`rounded-lg p-2 ${tool === t ? 'bg-indigo-100 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}
                        >
                            {icons[t]}
                        </button>
                    ),
                )}
                {!readOnly && (
                    <>
                        <span className="mx-1.5 my-0.5 h-px bg-slate-200" />
                        <button
                            type="button"
                            title="Shape libraries: AWS, Google Cloud, Azure, Kubernetes (L)"
                            onClick={() => setLibraryOpen((open) => !open)}
                            className={`rounded-lg p-2 ${libraryOpen ? 'bg-indigo-100 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}
                        >
                            {icons.library}
                        </button>
                    </>
                )}
            </div>

            {!readOnly && !presenting && libraryOpen && (
                <LibraryPanel onPick={(key) => placeIcon(key)} onClose={() => setLibraryOpen(false)} />
            )}

            {readOnly && !presenting && onComment && selectedElements.length === 1 && (
                <div
                    className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center rounded-xl border border-slate-200 bg-white p-1 text-sm text-slate-600 shadow-lg"
                    onPointerDown={(event) => event.stopPropagation()}
                >
                    <button
                        type="button"
                        onClick={onComment}
                        className="flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-slate-100"
                    >
                        {icons.comment}
                        Comments
                    </button>
                </div>
            )}

            {!readOnly && !presenting && selectedElements.length > 0 && !editingId && (
                <PropertiesBar
                    selection={selectedElements}
                    onChange={(updated) => commit(updated)}
                    onDelete={deleteSelection}
                    onDuplicate={() => duplicate(selectedElements)}
                    onArrange={arrange}
                    onGroup={canGroup(elements, selection) ? groupSelection : undefined}
                    onUngroup={canUngroup(elements, selection) ? ungroupSelection : undefined}
                    onComment={() => onComment?.()}
                    canComment={Boolean(onComment) && selectedElements.length === 1}
                />
            )}

            <div
                className="absolute right-3 bottom-3 flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 text-sm text-slate-600 shadow-lg"
                style={presenting ? { display: 'none' } : undefined}
            >
                {!readOnly && (
                    <>
                        <button
                            type="button"
                            title="Undo (⌘Z)"
                            aria-label="Undo"
                            className="rounded-lg p-1.5 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
                            onClick={undo}
                            disabled={!canUndo}
                        >
                            {icons.undo}
                        </button>
                        <button
                            type="button"
                            title="Redo (⇧⌘Z)"
                            aria-label="Redo"
                            className="rounded-lg p-1.5 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
                            onClick={redo}
                            disabled={!canRedo}
                        >
                            {icons.redo}
                        </button>
                        <span className="mx-1 h-5 w-px bg-slate-200" />
                    </>
                )}
                <button
                    type="button"
                    className="rounded-lg px-2 py-1 hover:bg-slate-100"
                    onClick={() => {
                        navigated();
                        zoomBy(1 / 1.2);
                    }}
                >
                    −
                </button>
                <button
                    type="button"
                    className="w-14 rounded-lg px-1 py-1 tabular-nums hover:bg-slate-100"
                    onClick={() => {
                        navigated();
                        fitToContent();
                    }}
                    title="Fit to content"
                >
                    {Math.round(viewport.zoom * 100)}%
                </button>
                <button
                    type="button"
                    className="rounded-lg px-2 py-1 hover:bg-slate-100"
                    onClick={() => {
                        navigated();
                        zoomBy(1.2);
                    }}
                >
                    +
                </button>
                {!readOnly && (
                    <>
                        <span className="mx-1 h-5 w-px bg-slate-200" />
                        <button
                            type="button"
                            title="Auto-layout left to right (⇧L). Arranges the selected shapes, or the whole board when nothing is selected."
                            className="rounded-lg p-1.5 hover:bg-slate-100"
                            onClick={() => arrange('right')}
                        >
                            {icons.layoutRight}
                        </button>
                        <button
                            type="button"
                            title="Auto-layout top to bottom. Arranges the selected shapes, or the whole board when nothing is selected."
                            className="rounded-lg p-1.5 hover:bg-slate-100"
                            onClick={() => arrange('down')}
                        >
                            {icons.layoutDown}
                        </button>
                    </>
                )}
                <span className="mx-1 h-5 w-px bg-slate-200" />
                {!readOnly && boardId !== undefined && (
                    <button
                        type="button"
                        className="rounded-lg px-2 py-1 hover:bg-slate-100"
                        onClick={() => setImportOpen(true)}
                    >
                        Import
                    </button>
                )}
                <div className="relative">
                    <button
                        type="button"
                        className="rounded-lg px-2 py-1 hover:bg-slate-100"
                        onClick={() => setExportOpen((open) => !open)}
                        aria-expanded={exportOpen}
                    >
                        Export
                    </button>
                    {exportOpen && (
                        <div className="absolute right-0 bottom-full mb-2 w-40 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                            {EXPORT_FORMATS.map(({ format, label }) => (
                                <button
                                    key={format}
                                    type="button"
                                    className="block w-full rounded-lg px-3 py-1.5 text-left hover:bg-slate-100"
                                    onClick={() => void exportAs(format)}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {menu && !readOnly && !presenting && selection.length > 0 && (
                <ContextMenu
                    at={menu}
                    onClose={() => setMenu(null)}
                    items={[
                        { label: 'Group', shortcut: '⌘G', run: groupSelection, enabled: canGroup(elements, selection) },
                        {
                            label: 'Ungroup',
                            shortcut: '⇧⌘G',
                            run: ungroupSelection,
                            enabled: canUngroup(elements, selection),
                        },
                        { label: 'Duplicate', shortcut: '⌘D', run: () => duplicate(selectedElements), enabled: true },
                        { label: 'Delete', shortcut: '⌫', run: deleteSelection, enabled: true },
                    ]}
                />
            )}

            {importOpen && !readOnly && boardId !== undefined && (
                <ImportDialog boardId={boardId} onImport={placeImported} onClose={() => setImportOpen(false)} />
            )}

            {Object.keys(elements).length === 0 && !presenting && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="rounded-xl bg-white/80 px-6 py-4 text-center text-sm text-slate-500 shadow-sm">
                        Pick a shape on the left and click the canvas, or double-click anywhere to add a sticky note.
                        <br />
                        Drag from a shape&apos;s blue dots to connect it to another shape.
                    </div>
                </div>
            )}
        </div>
    );
}

function resized<T extends Box>(original: T, handle: Handle, dx: number, dy: number): T {
    const min = 30;
    let { x, y, w, h } = original;

    if (handle.includes('e')) {
        w = Math.max(min, snap(original.w + dx));
    }
    if (handle.includes('s')) {
        h = Math.max(min, snap(original.h + dy));
    }
    if (handle.includes('w')) {
        w = Math.max(min, snap(original.w - dx));
        x = original.x + original.w - w;
    }
    if (handle.includes('n')) {
        h = Math.max(min, snap(original.h - dy));
        y = original.y + original.h - h;
    }

    return { ...original, x, y, w, h };
}

function resizedGroup(
    current: { handle: Handle; start: Point; originals: ShapeElement[]; from: Box },
    world: Point,
): ShapeElement[] {
    const to = resized(current.from, current.handle, world.x - current.start.x, world.y - current.start.y);

    return scaled(current.originals, current.from, to);
}

function GroupOutline({ box: outline, zoom, resizable }: { box: Box; zoom: number; resizable: boolean }) {
    const pad = 6 / zoom;
    const size = 9 / zoom;
    const corners: [Handle, number, number][] = [
        ['nw', outline.x, outline.y],
        ['ne', outline.x + outline.w, outline.y],
        ['sw', outline.x, outline.y + outline.h],
        ['se', outline.x + outline.w, outline.y + outline.h],
    ];

    return (
        <g data-export="skip">
            <rect
                x={outline.x - pad}
                y={outline.y - pad}
                width={outline.w + pad * 2}
                height={outline.h + pad * 2}
                fill="none"
                stroke="#6366f1"
                strokeWidth={1}
                strokeDasharray="5 4"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
            />
            {resizable &&
                corners.map(([handle, x, y]) => (
                    <rect
                        key={handle}
                        data-handle={handle}
                        x={x - size / 2}
                        y={y - size / 2}
                        width={size}
                        height={size}
                        fill="#fff"
                        stroke="#6366f1"
                        strokeWidth={1.5}
                        vectorEffect="non-scaling-stroke"
                        className={handle === 'nw' || handle === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize'}
                    />
                ))}
        </g>
    );
}

function ContextMenu({
    at,
    items,
    onClose,
}: {
    at: { x: number; y: number };
    items: { label: string; shortcut: string; run: () => void; enabled: boolean }[];
    onClose: () => void;
}) {
    return (
        <div
            role="menu"
            className="absolute z-20 w-48 rounded-xl border border-slate-200 bg-white p-1 text-sm text-slate-700 shadow-lg"
            style={{ left: at.x, top: at.y }}
            onPointerDown={(event) => event.stopPropagation()}
        >
            {items.map((item) => (
                <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    disabled={!item.enabled}
                    onClick={() => {
                        onClose();
                        item.run();
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left hover:bg-slate-100 disabled:text-slate-300 disabled:hover:bg-transparent"
                >
                    {item.label}
                    <span className="text-xs text-slate-400">{item.shortcut}</span>
                </button>
            ))}
        </div>
    );
}

function markerColor(color: string): string {
    return MARKER_COLORS.includes(color) ? color.slice(1) : '4b5563';
}

function ConnectorView({
    connector,
    path,
    selected,
    editing,
    commentCount,
}: {
    connector: ConnectorElement;
    path: ConnectorPath | null;
    selected: boolean;
    editing: boolean;
    commentCount: number;
}) {
    if (!path) {
        return null;
    }

    const { d, mid } = path;
    const color = markerColor(connector.stroke);

    return (
        <g data-id={connector.id} className="cursor-pointer">
            <path d={d} stroke="transparent" strokeWidth={14} fill="none" />
            <path
                d={d}
                fill="none"
                stroke={selected ? '#6366f1' : connector.stroke}
                strokeWidth={selected ? 2.5 : 1.75}
                strokeDasharray={connector.dashed ? '6 5' : undefined}
                markerEnd={connector.arrow !== 'none' ? `url(#arrow-end-${color})` : undefined}
                markerStart={connector.arrow === 'both' ? `url(#arrow-start-${color})` : undefined}
                vectorEffect="non-scaling-stroke"
            />
            {connector.label && !editing && (
                <foreignObject x={mid.x - 80} y={mid.y - 12} width={160} height={24} pointerEvents="none">
                    <div className="flex h-full items-center justify-center">
                        <span className="rounded bg-slate-50 px-1.5 text-xs leading-5 text-slate-700">
                            {connector.label}
                        </span>
                    </div>
                </foreignObject>
            )}
            {commentCount > 0 && (
                <g transform={`translate(${mid.x + (connector.label ? 70 : 10)} ${mid.y - 14})`} pointerEvents="none">
                    <circle r={10} fill="#6366f1" />
                    <text textAnchor="middle" dy="4" fontSize="11" fill="#fff" fontWeight="600">
                        {commentCount}
                    </text>
                </g>
            )}
        </g>
    );
}

function DraftConnector({ elements, draft, zoom }: { elements: Elements; draft: ConnectDraft; zoom: number }) {
    const anchor = elements[draft.anchor];
    const target = draft.target ? elements[draft.target] : undefined;

    if (!isShape(anchor)) {
        return null;
    }

    const start = draft.anchorPort
        ? portPoint(anchor, draft.anchorPort)
        : { x: anchor.x + anchor.w / 2, y: anchor.y + anchor.h / 2 };
    const end = isShape(target) && draft.targetPort ? portPoint(target, draft.targetPort) : draft.pointer;

    return (
        <g pointerEvents="none" data-export="skip">
            {isShape(target) && (
                <>
                    <rect
                        x={target.x - 4}
                        y={target.y - 4}
                        width={target.w + 8}
                        height={target.h + 8}
                        rx={6}
                        fill="none"
                        stroke="#6366f1"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                    />
                    {PORTS.map((port) => {
                        const p = portPoint(target, port);
                        const snapped = port === draft.targetPort;

                        return (
                            <circle
                                key={port}
                                data-port={port}
                                cx={p.x}
                                cy={p.y}
                                r={(snapped ? 7 : 5) / zoom}
                                fill={snapped ? '#6366f1' : '#fff'}
                                stroke="#6366f1"
                                strokeWidth={1.5}
                                vectorEffect="non-scaling-stroke"
                            />
                        );
                    })}
                </>
            )}
            <line
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                stroke="#6366f1"
                strokeWidth={2}
                strokeDasharray="5 4"
                vectorEffect="non-scaling-stroke"
                markerEnd="url(#arrow-end-6366f1)"
            />
        </g>
    );
}

/** Handles on a selected connector's ends: drag one onto another shape or port to re-attach it. */
function ConnectorEnds({ path, zoom }: { path: ConnectorPath; zoom: number }) {
    const ends: [ConnectEnd, Point][] = [
        ['from', path.start],
        ['to', path.end],
    ];

    return (
        <g data-export="skip">
            {ends.map(([end, p]) => (
                <g key={end} data-connector-end={end} className="cursor-move">
                    <circle cx={p.x} cy={p.y} r={11 / zoom} fill="transparent" />
                    <circle
                        cx={p.x}
                        cy={p.y}
                        r={5 / zoom}
                        fill="#fff"
                        stroke="#6366f1"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                    />
                </g>
            ))}
        </g>
    );
}

function SelectionHandles({ shape, zoom, showConnect }: { shape: ShapeElement; zoom: number; showConnect: boolean }) {
    const size = 9 / zoom;
    const corners: [Handle, number, number][] = [
        ['nw', shape.x, shape.y],
        ['ne', shape.x + shape.w, shape.y],
        ['sw', shape.x, shape.y + shape.h],
        ['se', shape.x + shape.w, shape.y + shape.h],
    ];
    const offset = 22 / zoom;
    const dots: [Port, number, number][] = [
        ['top', shape.x + shape.w / 2, shape.y - offset],
        ['right', shape.x + shape.w + offset, shape.y + shape.h / 2],
        ['bottom', shape.x + shape.w / 2, shape.y + shape.h + offset],
        ['left', shape.x - offset, shape.y + shape.h / 2],
    ];

    return (
        <g data-export="skip">
            {corners.map(([handle, x, y]) => (
                <rect
                    key={handle}
                    data-handle={handle}
                    x={x - size / 2}
                    y={y - size / 2}
                    width={size}
                    height={size}
                    fill="#fff"
                    stroke="#6366f1"
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                    className={handle === 'nw' || handle === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize'}
                />
            ))}
            {showConnect &&
                dots.map(([port, x, y]) => (
                    <g key={port} data-connect-from={shape.id} data-connect-port={port} className="cursor-crosshair">
                        <circle cx={x} cy={y} r={11 / zoom} fill="transparent" />
                        <circle
                            cx={x}
                            cy={y}
                            r={5 / zoom}
                            fill="#6366f1"
                            stroke="#fff"
                            strokeWidth={1.5}
                            vectorEffect="non-scaling-stroke"
                        />
                    </g>
                ))}
        </g>
    );
}

function TextEditor({
    element,
    path,
    viewport,
    value,
    onChange,
    onDone,
}: {
    element: BoardElement;
    path: ConnectorPath | null;
    viewport: Viewport;
    value: string;
    onChange: (value: string) => void;
    onDone: () => void;
}) {
    const ref = useRef<HTMLTextAreaElement>(null);

    useLayoutEffect(() => {
        const field = ref.current;
        field?.focus();
        field?.select();

        const frame = requestAnimationFrame(() => {
            if (document.activeElement !== field) {
                field?.focus();
            }
        });

        return () => cancelAnimationFrame(frame);
    }, [element.id]);

    let box: { x: number; y: number; w: number; h: number };
    let fontSize = 13;

    if (element.type === 'shape') {
        const area = textArea(element);
        box = { x: element.x + area.x, y: element.y + area.y, w: area.w, h: Math.max(area.h, 28) };
        fontSize = element.fontSize;
    } else {
        if (!path) {
            return null;
        }

        const { mid } = path;
        box = { x: mid.x - 80, y: mid.y - 14, w: 160, h: 28 };
    }

    return (
        <textarea
            ref={ref}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onBlur={onDone}
            onKeyDown={(event) => {
                if (
                    event.key === 'Escape' ||
                    (event.key === 'Enter' && (event.metaKey || event.ctrlKey || element.type === 'connector'))
                ) {
                    event.preventDefault();
                    onDone();
                }
            }}
            placeholder={element.type === 'connector' ? 'Label' : 'Type…'}
            className={`absolute resize-none rounded border border-indigo-400 bg-white/95 p-1 leading-snug shadow outline-none ${element.type === 'shape' && element.kind === 'sticky' ? 'text-left' : 'text-center'}`}
            style={{
                left: viewport.x + box.x * viewport.zoom,
                top: viewport.y + box.y * viewport.zoom,
                width: box.w * viewport.zoom,
                height: box.h * viewport.zoom,
                fontSize: fontSize * viewport.zoom,
            }}
        />
    );
}
