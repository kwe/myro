import { describe, expect, it } from 'vite-plus/test';
import { connector, layered, shape } from './elements';

describe('layered', () => {
    it('keeps frames under connectors and connectors under shapes', () => {
        const box = shape('rect', 0, 0, { id: 'box', z: 1 });
        const frame = shape('frame', 0, 0, { id: 'frame', z: 3 });
        const line = connector('box', 'box', { id: 'line', z: 2 });

        const layers = layered({ box, frame, line });

        expect(layers.back).toEqual([]);
        expect(layers.frames.map((e) => e.id)).toEqual(['frame']);
        expect(layers.connectors.map((e) => e.id)).toEqual(['line']);
        expect(layers.shapes.map((e) => e.id)).toEqual(['box']);
    });

    it('puts shapes sent to back beneath frames and connectors', () => {
        const cloud = shape('cloud', 0, 0, { id: 'cloud', z: -5 });
        const older = shape('rect', 0, 0, { id: 'older', z: -2 });
        const frame = shape('frame', 0, 0, { id: 'frame', z: 1 });
        const line = connector('a', 'b', { id: 'line', z: 2 });

        const layers = layered({ cloud, older, frame, line });

        expect(layers.back.map((e) => e.id)).toEqual(['cloud', 'older']);
        expect(layers.frames.map((e) => e.id)).toEqual(['frame']);
        expect(layers.connectors.map((e) => e.id)).toEqual(['line']);
        expect(layers.shapes).toEqual([]);
    });
});
