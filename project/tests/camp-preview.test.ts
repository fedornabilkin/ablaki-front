import { describe, expect, it } from 'vitest';
import { levels, previewCells, previewPlaces, zoomTarget, type PreviewLevel } from '../src/entities/world/campPreview';
import { buildMapScene, plotAt, plotCenter } from '../src/entities/world/mapScene';

describe('read-only campsite', () => {
  it('uses the same four sites on distinct open cells in both layouts', () => {
    const cells = previewCells('camp');
    const yard = previewPlaces('camp', 'yard'), edge = previewPlaces('camp', 'edge');
    expect(yard.map(p => p.name)).toEqual(edge.map(p => p.name));
    for (const places of [yard, edge]) {
      const coords = places.map(p => p.node.coordinates);
      expect(new Set(coords.map(p => JSON.stringify(p))).size).toBe(4);
      for (const p of coords) expect(cells).toContainEqual({ ...p, state: 'open' });
      const { grid } = buildMapScene(places.map(p => p.node), cells);
      const hit = plotAt(grid, plotCenter(grid, coords[0]));
      expect(zoomTarget('camp', places === yard ? 'yard' : 'edge', 1.8, 1, hit)).toBe('shop');
    }
    expect(edge[0].node.coordinates).not.toEqual(yard[0].node.coordinates);
  });
  it('descends only on the zoomed object and uses distinct return thresholds', () => {
    expect(zoomTarget('camp', 'edge', 2, 1, { x: 0, y: 0 })).toBeUndefined();
    expect(zoomTarget('camp', 'yard', 1.79, 1, { x: 0, y: 0 })).toBeUndefined();
    expect(zoomTarget('camp', 'yard', 2, -1, { x: 0, y: 0 })).toBeUndefined();
    expect(zoomTarget('camp', 'yard', .66, -1)).toBeUndefined();
    for (const key of Object.keys(levels) as PreviewLevel[]) {
      const parent = zoomTarget(key, 'yard', .65, -1);
      expect(parent).toBe(levels[key].parent);
      if (parent) expect(zoomTarget(parent, 'yard', 2, 1, { x: 0, y: 0 })).toBe(key);
    }
  });
});
