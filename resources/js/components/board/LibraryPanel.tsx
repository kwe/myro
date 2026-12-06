import { useState } from 'react';
import { contrastText } from '../../lib/colors';
import { LIBRARIES, type LibraryIcon, glyphPath, searchIcons } from '../../lib/shapeLibraries';

export const ICON_DRAG_TYPE = 'application/x-myro-icon';

interface Props {
    onPick: (key: string) => void;
    onClose: () => void;
}

export function LibraryPanel({ onPick, onClose }: Props) {
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(LIBRARIES[1].key);
    const icons = query.trim() ? searchIcons(query) : (LIBRARIES.find((lib) => lib.key === active)?.icons ?? []);

    return (
        <div className="absolute top-3 bottom-3 left-16 flex w-72 flex-col rounded-xl border border-slate-200 bg-white shadow-lg">
            <div className="flex items-center justify-between px-3 pt-3">
                <h2 className="text-sm font-semibold text-slate-700">Shape libraries</h2>
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    aria-label="Close shape libraries"
                >
                    ×
                </button>
            </div>

            <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search icons, e.g. queue or lambda"
                className="mx-3 mt-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-400"
            />

            {!query.trim() && (
                <div className="mx-3 mt-2 flex flex-wrap gap-1" role="tablist">
                    {LIBRARIES.map((lib) => (
                        <button
                            key={lib.key}
                            type="button"
                            role="tab"
                            aria-selected={active === lib.key}
                            onClick={() => setActive(lib.key)}
                            className={`rounded-full px-2.5 py-0.5 text-xs ${active === lib.key ? 'bg-indigo-100 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}
                        >
                            {lib.name}
                        </button>
                    ))}
                </div>
            )}

            <div className="mt-2 grid flex-1 auto-rows-min grid-cols-3 gap-1 overflow-y-auto px-2 pb-3">
                {icons.map((icon) => (
                    <IconTile key={icon.key} icon={icon} onPick={onPick} />
                ))}
                {icons.length === 0 && (
                    <p className="col-span-3 px-1 py-4 text-center text-sm text-slate-400">No icons match.</p>
                )}
            </div>

            <p className="border-t border-slate-100 px-3 py-2 text-[11px] leading-snug text-slate-400">
                Click to add, or drag onto the board. Icons are Myro&apos;s own, not vendor artwork.
            </p>
        </div>
    );
}

function IconTile({ icon, onPick }: { icon: LibraryIcon; onPick: (key: string) => void }) {
    return (
        <button
            type="button"
            draggable
            title={icon.name}
            onClick={() => onPick(icon.key)}
            onDragStart={(event) => {
                event.dataTransfer.setData(ICON_DRAG_TYPE, icon.key);
                event.dataTransfer.effectAllowed = 'copy';
            }}
            className="flex flex-col items-center gap-1 rounded-lg p-1.5 text-center hover:bg-slate-100"
        >
            <svg viewBox="0 0 24 24" width="36" height="36" className="shrink-0">
                <rect width="24" height="24" rx="4.5" fill={icon.color} />
                <path
                    d={glyphPath(icon.key)}
                    transform="translate(4.5 4.5) scale(0.625)"
                    fill="none"
                    stroke={contrastText(icon.color, 3)}
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </svg>
            <span className="line-clamp-2 text-[11px] leading-tight break-words text-slate-600">{icon.name}</span>
        </button>
    );
}
