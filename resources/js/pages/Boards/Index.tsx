import { Head, Link, router, useForm } from '@inertiajs/react';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { TEMPLATES, type Template } from '../../lib/templates';
import { AppLayout } from '../../layouts/AppLayout';
import type { Board } from '../../types';

interface Props {
    boards: Board[];
}

export default function Index({ boards }: Props) {
    const [template, setTemplate] = useState<Template>(TEMPLATES[0]);
    const form = useForm({ name: '' });

    const create = (event: FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({ name: data.name.trim() || template.name, elements: template.build() }));
        form.post('/boards');
    };

    const destroy = (board: Board) => {
        if (window.confirm(`Delete “${board.name}”? This can't be undone.`)) {
            router.delete(`/boards/${board.id}`);
        }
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

            <section>
                <h2 className="mb-4 text-lg font-semibold">Your boards</h2>
                {boards.length === 0 ? (
                    <p className="text-sm text-slate-500">
                        No boards yet. Create one above, or open an invite link a teammate shared.
                    </p>
                ) : (
                    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {boards.map((board) => (
                            <li
                                key={board.id}
                                className="group relative rounded-xl border border-slate-200 bg-white p-4 hover:border-indigo-300 hover:shadow-sm"
                            >
                                <Link href={`/boards/${board.id}`} className="block">
                                    <div className="font-medium">{board.name}</div>
                                    <div className="mt-1 text-xs text-slate-500">
                                        {Object.keys(board.elements ?? {}).length} elements · owned by{' '}
                                        {board.user?.name} · updated {new Date(board.updated_at).toLocaleDateString()}
                                    </div>
                                </Link>
                                <button
                                    type="button"
                                    onClick={() => destroy(board)}
                                    className="absolute top-3 right-3 text-xs text-slate-400 opacity-0 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 group-hover:opacity-100 hover:text-red-600 focus:opacity-100"
                                >
                                    Delete
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </AppLayout>
    );
}

function TemplatePreview({ template }: { template: Template }) {
    const elements = Object.values(template.build()).filter((e) => e.type === 'shape');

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
