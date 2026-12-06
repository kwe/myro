import { Head, router, useForm } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { BoardCard } from '../../components/dashboard/BoardCard';
import { visitBoards } from '../../components/dashboard/filters';
import { Sidebar } from '../../components/dashboard/Sidebar';
import { TEMPLATES, type Template } from '../../lib/templates';
import { AppLayout } from '../../layouts/AppLayout';
import type { BoardFilters, DashboardBoard, Folder, ShapeElement } from '../../types';

interface Props {
    boards: DashboardBoard[];
    folders: Folder[];
    tags: string[];
    filters: BoardFilters;
}

export default function Index({ boards, folders, tags, filters }: Props) {
    const [template, setTemplate] = useState<Template>(TEMPLATES[0]);
    const form = useForm({ name: '' });

    const create = (event: FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({ name: data.name.trim() || template.name, elements: template.build() }));
        form.post('/boards');
    };

    return (
        <AppLayout>
            <Head title="Boards" />

            <section className="mb-12">
                <h1 className="mb-1 text-2xl font-semibold">Start a new board</h1>
                <p className="mb-6 text-sm text-slate-500">Pick a template, name it, and invite your team.</p>

                <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
                    {TEMPLATES.map((t) => (
                        <button
                            key={t.key}
                            type="button"
                            onClick={() => setTemplate(t)}
                            className={`rounded-xl border bg-white p-3 text-left transition ${template.key === t.key ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200 hover:border-slate-300'}`}
                        >
                            <TemplatePreview template={t} />
                            <div className="mt-2 text-sm font-medium">{t.name}</div>
                            <div className="text-xs text-slate-500">{t.description}</div>
                        </button>
                    ))}
                </div>

                <form onSubmit={create} className="flex max-w-xl gap-2">
                    <input
                        value={form.data.name}
                        onChange={(event) => form.setData('name', event.target.value)}
                        placeholder={template.name}
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    />
                    <button
                        type="submit"
                        disabled={form.processing}
                        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                        Create board
                    </button>
                </form>
                {form.errors.name && <p className="mt-1 text-sm text-red-600">{form.errors.name}</p>}
            </section>

            <section className="grid gap-8 md:grid-cols-[13rem_1fr]">
                <Sidebar filters={filters} folders={folders} tags={tags} />
                <div>
                    <DashboardHeader filters={filters} folders={folders} />
                    {boards.length === 0 ? (
                        <EmptyState filters={filters} />
                    ) : (
                        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {boards.map((board) => (
                                <BoardCard key={board.id} board={board} folders={folders} search={filters.q} />
                            ))}
                        </ul>
                    )}
                </div>
            </section>
        </AppLayout>
    );
}

function DashboardHeader({ filters, folders }: { filters: BoardFilters; folders: Folder[] }) {
    const [search, setSearch] = useState(filters.q);
    const [applied, setApplied] = useState(filters.q);
    const timer = useRef<number | undefined>(undefined);
    const folder = folders.find((f) => f.id === filters.folder);

    if (filters.q !== applied) {
        setApplied(filters.q);
        setSearch(filters.q);
    }

    useEffect(() => () => window.clearTimeout(timer.current), []);

    const changeSearch = (value: string) => {
        setSearch(value);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => visitBoards({ ...filters, q: value }, ['boards', 'filters']), 250);
    };

    const title = filters.favorites
        ? 'Favorites'
        : folder
          ? folder.name
          : filters.tag
            ? `#${filters.tag}`
            : 'Your boards';

    const rename = () => {
        const name = folder && window.prompt('Rename folder', folder.name)?.trim();
        if (folder && name && name !== folder.name) {
            router.patch(
                `/folders/${folder.id}`,
                { name },
                {
                    preserveScroll: true,
                    onError: (errors) => window.alert(errors.name ?? 'Could not rename the folder.'),
                },
            );
        }
    };

    const remove = () => {
        if (folder && window.confirm(`Delete the “${folder.name}” folder? Its boards stay on your dashboard.`)) {
            router.delete(`/folders/${folder.id}`);
        }
    };

    return (
        <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 className="mr-auto flex items-center gap-3 text-lg font-semibold">
                {title}
                {folder && (
                    <span className="flex gap-2 text-xs font-normal">
                        <button type="button" onClick={rename} className="text-slate-400 hover:text-slate-700">
                            Rename
                        </button>
                        <button type="button" onClick={remove} className="text-slate-400 hover:text-red-600">
                            Delete
                        </button>
                    </span>
                )}
            </h2>
            <input
                type="search"
                value={search}
                onChange={(event) => changeSearch(event.target.value)}
                maxLength={100}
                placeholder="Search boards, shapes and labels…"
                aria-label="Search boards"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 sm:w-72"
            />
        </div>
    );
}

function EmptyState({ filters }: { filters: BoardFilters }) {
    const filtered = filters.q || filters.favorites || filters.folder || filters.tag;

    return (
        <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            {filters.q
                ? `No boards match “${filters.q}”.`
                : filtered
                  ? 'No boards here yet.'
                  : 'No boards yet. Create one above, or open an invite link a teammate shared.'}
        </p>
    );
}

function TemplatePreview({ template }: { template: Template }) {
    const elements = Object.values(template.build()).filter(
        (e): e is ShapeElement => e.type === 'shape' && e.kind !== 'text',
    );

    if (elements.length === 0) {
        return (
            <div className="flex h-20 items-center justify-center rounded-lg bg-slate-50 text-2xl text-slate-300">
                +
            </div>
        );
    }

    const minX = Math.min(...elements.map((e) => e.x));
    const minY = Math.min(...elements.map((e) => e.y));
    const maxX = Math.max(...elements.map((e) => e.x + e.w));
    const maxY = Math.max(...elements.map((e) => e.y + e.h));

    return (
        <svg
            viewBox={`${minX - 20} ${minY - 20} ${maxX - minX + 40} ${maxY - minY + 40}`}
            className="h-20 w-full rounded-lg bg-slate-50"
        >
            {elements.map((e) => (
                <rect
                    key={e.id}
                    x={e.x}
                    y={e.y}
                    width={e.w}
                    height={e.h}
                    rx={e.kind === 'ellipse' || e.kind === 'person' ? Math.min(e.w, e.h) / 2 : 8}
                    fill={e.kind === 'frame' ? 'none' : e.fill === 'transparent' ? '#fff' : e.fill}
                    stroke={e.kind === 'sticky' ? 'none' : '#94a3b8'}
                    strokeWidth={6}
                    strokeDasharray={e.kind === 'frame' ? '16 12' : undefined}
                />
            ))}
        </svg>
    );
}
