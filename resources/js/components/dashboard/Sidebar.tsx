import { router } from '@inertiajs/react';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import type { BoardFilters, Folder } from '../../types';
import { visitBoards } from './filters';

interface Props {
    filters: BoardFilters;
    folders: Folder[];
    tags: string[];
}

export function Sidebar({ filters, folders, tags }: Props) {
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState('');
    const [error, setError] = useState<string | null>(null);
    const scoped = filters.favorites || filters.folder !== null || filters.tag !== null;

    const createFolder = (event: FormEvent) => {
        event.preventDefault();
        router.post(
            '/folders',
            { name },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setName('');
                    setError(null);
                    setCreating(false);
                },
                onError: (errors) => setError(errors.name ?? 'Could not create the folder.'),
            },
        );
    };

    return (
        <nav className="space-y-6 text-sm" aria-label="Board filters">
            <div className="space-y-0.5">
                <SidebarLink active={!scoped} onClick={() => visitBoards({ q: filters.q })}>
                    <span>All boards</span>
                </SidebarLink>
                <SidebarLink active={filters.favorites} onClick={() => visitBoards({ q: filters.q, favorites: true })}>
                    <span className="flex items-center gap-2">
                        <Star filled className="h-3.5 w-3.5 text-amber-400" /> Favorites
                    </span>
                </SidebarLink>
            </div>

            <div>
                <div className="mb-1 flex items-center justify-between px-2">
                    <h3 className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Folders</h3>
                    <button
                        type="button"
                        onClick={() => setCreating((open) => !open)}
                        className="rounded px-1 text-base leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        aria-label="New folder"
                    >
                        +
                    </button>
                </div>
                {creating && (
                    <form onSubmit={createFolder} className="mb-1 px-2">
                        <input
                            autoFocus
                            value={name}
                            onChange={(event) => {
                                setName(event.target.value);
                                setError(null);
                            }}
                            maxLength={60}
                            onKeyDown={(event) => event.key === 'Escape' && setCreating(false)}
                            placeholder="Folder name"
                            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm outline-none focus:border-indigo-500"
                        />
                        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
                    </form>
                )}
                <div className="space-y-0.5">
                    {folders.map((folder) => (
                        <SidebarLink
                            key={folder.id}
                            active={filters.folder === folder.id}
                            onClick={() => visitBoards({ q: filters.q, folder: folder.id })}
                        >
                            <span className="flex min-w-0 items-center gap-2">
                                <FolderIcon />
                                <span className="truncate">{folder.name}</span>
                            </span>
                            <span className="text-xs text-slate-400">{folder.boards_count}</span>
                        </SidebarLink>
                    ))}
                    {folders.length === 0 && !creating && (
                        <p className="px-2 text-xs text-slate-400">Group boards into folders with +.</p>
                    )}
                </div>
            </div>

            {tags.length > 0 && (
                <div>
                    <h3 className="mb-2 px-2 text-xs font-semibold tracking-wide text-slate-400 uppercase">Tags</h3>
                    <div className="flex flex-wrap gap-1.5 px-2">
                        {tags.map((tag) => (
                            <button
                                key={tag}
                                type="button"
                                onClick={() => visitBoards({ q: filters.q, tag: filters.tag === tag ? null : tag })}
                                className={`rounded-full px-2 py-0.5 text-xs ${filters.tag === tag ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                            >
                                #{tag}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </nav>
    );
}

function SidebarLink({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left ${active ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}
        >
            {children}
        </button>
    );
}

export function Star({ filled, className = '' }: { filled: boolean; className?: string }) {
    return (
        <svg
            viewBox="0 0 20 20"
            className={className}
            fill={filled ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth={1.5}
        >
            <path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" strokeLinejoin="round" />
        </svg>
    );
}

function FolderIcon() {
    return (
        <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0 text-slate-400" fill="currentColor">
            <path d="M2 5.5A1.5 1.5 0 013.5 4h4l2 2h7A1.5 1.5 0 0118 7.5v7a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 012 14.5z" />
        </svg>
    );
}
