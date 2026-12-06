import { describe, expect, it } from 'vite-plus/test';

import type { Elements, ShapeElement } from '../types';
import { shape } from './elements';
import { fitRect, isWorldRect, sameRect, slides, visibleRect } from './viewing';

function frame(id: string, x: number, y: number, text = '', w = 400, h = 300): ShapeElement {
    return { ...shape('frame', x, y), id, x, y, w, h, text };
}

function board(...shapes: ShapeElement[]): Elements {
    return Object.fromEntries(shapes.map((s) => [s.id, s]));
}

describe('slides', () => {
    it('orders frames in rows, top to bottom and left to right', () => {
        const deck = slides(
            board(
                frame('c', 0, 500, 'Third'),
                frame('b', 500, 20, 'Second'),
                frame('a', 0, 0, 'First'),
                frame('d', 500, 480, 'Fourth'),
            ),
        );

        expect(deck.map((s) => s.title)).toEqual(['First', 'Second', 'Third', 'Fourth']);
        expect(deck[1].rect).toEqual({ x: 500, y: 20, w: 400, h: 300 });
    });

    it('names untitled frames by position', () => {
        expect(slides(board(frame('a', 0, 0), frame('b', 500, 0, '   '))).map((s) => s.title)).toEqual([
            'Frame 1',
            'Frame 2',
        ]);
    });

    it('uses the first line of a frame title', () => {
        expect(slides(board(frame('a', 0, 0, 'Checkout\nflow')))[0].title).toBe('Checkout');
    });

    it('presents a board without frames as one overview slide', () => {
        const deck = slides(board({ ...shape('rect', 0, 0), id: 'r', x: 10, y: 20, w: 100, h: 50 }));

        expect(deck).toEqual([{ id: 'overview', title: 'Overview', rect: { x: 10, y: 20, w: 100, h: 50 } }]);
    });

    it('has nothing to present on an empty board', () => {
        expect(slides({})).toEqual([]);
    });
});

describe('fitRect', () => {
    it('centers the area and zooms until it fills the tighter side', () => {
        const viewport = fitRect({ x: 100, y: 100, w: 400, h: 200 }, 1000, 800);

        expect(viewport.zoom).toBe(2.5);
        expect(visibleRect(viewport, 1000, 800)).toEqual({ x: 100, y: 40, w: 400, h: 320 });
    });

    it('leaves padding around the area', () => {
        expect(fitRect({ x: 0, y: 0, w: 900, h: 100 }, 1000, 1000, 50).zoom).toBe(1);
    });

    it('shows everything a leader sees on a follower screen of another shape', () => {
        const leader = visibleRect({ x: -200, y: 50, zoom: 2 }, 1600, 900);
        const follower = visibleRect(fitRect(leader, 800, 800), 800, 800);

        expect(follower.x).toBeLessThanOrEqual(leader.x);
        expect(follower.y).toBeLessThanOrEqual(leader.y);
        expect(follower.x + follower.w).toBeGreaterThanOrEqual(leader.x + leader.w);
        expect(follower.y + follower.h).toBeGreaterThanOrEqual(leader.y + leader.h);
    });

    it('stays within the zoom limits', () => {
        expect(fitRect({ x: 0, y: 0, w: 1, h: 1 }, 1000, 1000).zoom).toBe(4);
        expect(fitRect({ x: 0, y: 0, w: 1e6, h: 1e6 }, 1000, 1000).zoom).toBe(0.01);
    });

    it('zooms out past the manual limit rather than crop a leader at minimum zoom', () => {
        const leader = visibleRect({ x: 0, y: 0, zoom: 0.1 }, 1600, 900);
        const follower = visibleRect(fitRect(leader, 800, 800), 800, 800);

        expect(follower.w).toBeGreaterThanOrEqual(leader.w);
        expect(follower.h).toBeGreaterThanOrEqual(leader.h);
    });
});

describe('isWorldRect', () => {
    it('accepts only finite areas with a size', () => {
        expect(isWorldRect({ x: 0, y: -5, w: 10, h: 10 })).toBe(true);
        expect(isWorldRect({ x: 0, y: 0, w: 0, h: 10 })).toBe(false);
        expect(isWorldRect({ x: Number.NaN, y: 0, w: 10, h: 10 })).toBe(false);
        expect(isWorldRect({ x: '1', y: 0, w: 10, h: 10 })).toBe(false);
        expect(isWorldRect(null)).toBe(false);
    });
});

describe('sameRect', () => {
    it('compares areas by value', () => {
        expect(sameRect({ x: 1, y: 2, w: 3, h: 4 }, { x: 1, y: 2, w: 3, h: 4 })).toBe(true);
        expect(sameRect({ x: 1, y: 2, w: 3, h: 4 }, { x: 1, y: 2, w: 3, h: 5 })).toBe(false);
        expect(sameRect(null, { x: 1, y: 2, w: 3, h: 4 })).toBe(false);
    });
});
