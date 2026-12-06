import { router } from '@inertiajs/react';

import type { BoardFilters } from '../../types';

export function visitBoards(filters: Partial<BoardFilters>) {
    const query: Record<string, string> = {};

    if (filters.q) query.q = filters.q;
    if (filters.folder) query.folder = String(filters.folder);
    if (filters.tag) query.tag = filters.tag;
    if (filters.favorites) query.favorites = '1';

    router.get('/boards', query, { preserveState: true, preserveScroll: true, replace: true });
}

export function matchingSnippets(elements: Record<string, { type: string; text?: string; label?: string }>, q: string) {
    const needle = q.trim().toLowerCase();

    if (!needle) return [];

    return Object.values(elements)
        .map((element) => (element.type === 'connector' ? element.label : element.text) ?? '')
        .filter((text) => text.toLowerCase().includes(needle))
        .slice(0, 3);
}
