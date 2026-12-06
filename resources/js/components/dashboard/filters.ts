import { router } from '@inertiajs/react';

import type { BoardFilters } from '../../types';

export function visitBoards(filters: Partial<BoardFilters>, only?: string[]) {
    const query: Record<string, string> = {};

    if (filters.q) query.q = filters.q;
    if (filters.folder) query.folder = String(filters.folder);
    if (filters.tag) query.tag = filters.tag;
    if (filters.favorites) query.favorites = '1';

    router.get('/boards', query, { preserveState: true, preserveScroll: true, replace: true, ...(only && { only }) });
}
