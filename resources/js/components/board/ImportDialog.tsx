import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';

import { HttpError, sendJson } from '../../lib/http';
import type { Elements } from '../../types';

interface Props {
    boardId: number;
    onImport: (elements: Elements) => void;
    onClose: () => void;
}

const EXAMPLE = `flowchart LR
    web[Web app] --> api{{API gateway}}
    api -->|REST| orders(Orders service)
    orders --> db[(Orders DB)]`;

export function ImportDialog({ boardId, onImport, onClose }: Props) {
    const [source, setSource] = useState('');
    const [fileName, setFileName] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];

        if (file) {
            setSource(await file.text());
            setFileName(file.name);
            setError(null);
        }
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setError(null);

        try {
            const response = await sendJson('POST', `/boards/${boardId}/imports`, { source });
            const { elements } = (await response.json()) as { elements: Elements };
            onImport(elements);
        } catch (failure) {
            setError(
                failure instanceof HttpError && failure.errors.source
                    ? failure.errors.source[0]
                    : 'Something went wrong importing that diagram. Please try again.',
            );
        } finally {
            setBusy(false);
        }
    }

    return (
        <div
            className="absolute inset-0 z-20 flex items-center justify-center bg-slate-900/20"
            onPointerDown={(event) => event.target === event.currentTarget && onClose()}
        >
            <form
                onSubmit={submit}
                onKeyDown={(event) => {
                    // Keep keys meant for the dialog away from the board's shortcuts behind it.
                    event.stopPropagation();

                    if (event.key === 'Escape') {
                        onClose();
                    }
                }}
                className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
            >
                <h2 className="text-base font-semibold text-slate-900">Import a diagram</h2>
                <p className="mt-1 text-sm text-slate-500">
                    Choose a draw.io file, or paste draw.io XML or a Mermaid flowchart. It&apos;s added beside
                    what&apos;s already on the board.
                </p>

                <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40">
                    <input
                        type="file"
                        accept=".drawio,.xml,.mmd,.mermaid,.md,.txt"
                        className="sr-only"
                        onChange={(event) => void chooseFile(event)}
                    />
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">Choose file</span>
                    <span className="truncate">{fileName ?? '.drawio, .xml or .mmd'}</span>
                </label>

                <textarea
                    value={source}
                    onChange={(event) => {
                        setSource(event.target.value);
                        setFileName(null);
                    }}
                    placeholder={EXAMPLE}
                    spellCheck={false}
                    autoFocus
                    rows={9}
                    className="mt-3 w-full resize-y rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 focus:outline-none"
                />

                {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

                <div className="mt-4 flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={busy || !source.trim()}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                        {busy ? 'Importing…' : 'Import'}
                    </button>
                </div>
            </form>
        </div>
    );
}
