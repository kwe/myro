import { Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import type { FormEvent } from 'react';

import type { DashboardBoard, Folder, SharedProps } from '../../types';
import { visitBoards } from './filters';
import { Highlight } from './Highlight';
import { Star } from './Sidebar';

interface Props {
    board: DashboardBoard;
    folders: Folder[];
    search: string;
}

const options = { preserveScroll: true, preserveState: true };

export function BoardCard({ board, folders, search }: Props) {
    const [editingTags, setEditingTags] = useState(false);
    const [tagText, setTagText] = useState('');
    const [tagError, setTagError] = useState<string | null>(null);
    const favorite = board.join.favorited_at !== null;
    const snippets = board.matches;
    const canTag = board.join.role === 'editor';
    const isOwner = usePage<SharedProps>().props.auth.user?.id === board.user_id;

    const toggleFavorite = () => {
        if (favorite) {
            router.delete(`/boards/${board.id}/favorite`, options);
        } else {
            router.post(`/boards/${board.id}/favorite`, {}, options);
        }
    };

    const move = (folder: string) => {
        router.put(`/boards/${board.id}/folder`, { folder_id: folder ? Number(folder) : null }, options);
    };

    const saveTags = (event: FormEvent) => {
        event.preventDefault();
        const tags = tagText
            .split(',')
            .map((tag) => tag.trim())
            .filter(Boolean);
        router.put(
            `/boards/${board.id}/tags`,
            { tags },
            {
                ...options,
                onSuccess: () => setEditingTags(false),
                onError: (errors) => setTagError(Object.values(errors)[0] ?? 'Could not save the tags.'),
            },
        );
    };

    const editTags = () => {
        setTagText(board.tags.join(', '));
        setTagError(null);
        setEditingTags(true);
    };

    const destroy = () => {
        if (window.confirm(`Delete “${board.name}”? This can't be undone.`)) {
            router.delete(`/boards/${board.id}`);
        }
    };

    return (
        <li className="group relative flex flex-col rounded-xl border border-slate-200 bg-white p-4 hover:border-indigo-300 hover:shadow-sm">
            <button
                type="button"
                onClick={toggleFavorite}
                aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
                aria-pressed={favorite}
                className={`absolute top-3.5 right-3 rounded p-0.5 ${favorite ? 'text-amber-400' : 'text-slate-300 hover:text-amber-400'}`}
            >
                <Star filled={favorite} className="h-4.5 w-4.5" />
            </button>

            <Link href={`/boards/${board.id}`} className="block pr-6">
                <div className="font-medium">
                    <Highlight text={board.name} term={search} />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                    {board.element_count} elements · owned by {board.user?.name} · updated{' '}
                    {new Date(board.updated_at).toLocaleDateString()}
                </div>
            </Link>

            {snippets.length > 0 && (
                <ul className="mt-2 space-y-0.5 border-l-2 border-amber-200 pl-2 text-xs text-slate-600">
                    {snippets.map((text, index) => (
                        <li key={index} className="truncate">
                            <Highlight text={text} term={search} />
                        </li>
                    ))}
                </ul>
            )}

            {editingTags ? (
                <form onSubmit={saveTags} className="mt-3">
                    <input
                        autoFocus
                        value={tagText}
                        onChange={(event) => {
                            setTagText(event.target.value);
                            setTagError(null);
                        }}
                        onKeyDown={(event) => event.key === 'Escape' && setEditingTags(false)}
                        placeholder="design, backend, q3"
                        aria-label="Tags, separated by commas"
                        className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs outline-none focus:border-indigo-500"
                    />
                    {tagError && <p className="mt-1 text-xs text-red-600">{tagError}</p>}
                </form>
            ) : (
                <div className="mt-3 flex flex-wrap gap-1">
                    {board.tags.map((tag) => (
                        <button
                            key={tag}
                            type="button"
                            onClick={() => visitBoards({ tag })}
                            className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-200"
                        >
                            #<Highlight text={tag} term={search} />
                        </button>
                    ))}
                    {canTag && (
                        <button
                            type="button"
                            onClick={editTags}
                            className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-xs text-slate-400 hover:border-slate-400 hover:text-slate-600"
                        >
                            {board.tags.length ? 'Edit tags' : '+ Tag'}
                        </button>
                    )}
                </div>
            )}

            <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs">
                <select
                    value={board.join.folder_id ?? ''}
                    onChange={(event) => move(event.target.value)}
                    aria-label="Folder"
                    className="max-w-[60%] rounded-md border border-transparent bg-transparent py-0.5 text-slate-500 hover:border-slate-200 focus:border-indigo-500"
                >
                    <option value="">No folder</option>
                    {folders.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                            {folder.name}
                        </option>
                    ))}
                </select>
                {isOwner && (
                    <button
                        type="button"
                        onClick={destroy}
                        className="text-slate-400 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-red-600 focus:opacity-100 [@media(hover:none)]:opacity-100"
                    >
                        Delete
                    </button>
                )}
            </div>
        </li>
    );
}
