import { describe, expect, it } from 'vitest';
import { conflicts, zoomTarget } from '../src/entities/world/mapZoom';
import type { WorldMapData, WorldNode } from '../src/entities/world/types';

const node = { id: 12, parent_id: 7 } as WorldNode;
const cell = { x: 1, y: 0 };
const building = { id: 42, type: 'BUILDING', status: 'active', parent_id: node.id, coordinates: { x: 0, y: 0 },
  footprint: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 1 }, { x: 0, y: 1 }] } as WorldNode;
const map: WorldMapData = { node_id: 12, bounds: { x: -2, y: -2, width: 5, height: 5 }, items: [building], cells: [], can_expand: false };

describe('navigation on a server map', () => {
  it('uses the parent id, zoom direction and an entire building footprint', () => {
    expect(zoomTarget(node, map, .65, -1)).toBe(7);
    expect(zoomTarget(node, map, .65, 1)).toBeUndefined();
    expect(zoomTarget(node, map, 1.8, 1, cell)).toBe(42);
    expect(zoomTarget(node, map, 1.79, 1, cell)).toBeUndefined();
    expect(zoomTarget(node, map, 2, 1, { x: 2, y: 0 })).toBeUndefined();
    expect(zoomTarget(node, map, 2, -1, cell)).toBeUndefined();
    expect(conflicts(map)).toEqual([]);
  });
  it('reports collisions without moving objects or guessing a destination', () => {
    const other = { ...building, id: 43, coordinates: cell, footprint: null };
    for (const data of [{ ...map, items: [building, other] }, { ...map, equipment_cells: [cell] }]) {
      expect(conflicts(data)).toEqual(['1, 0']);
      expect(zoomTarget(node, data, 2, 1, cell)).toBeUndefined();
    }
    expect(conflicts({ ...map, equipment_cells: [{ x: -3, y: 0 }] })).toEqual(['-3, 0']);
    expect(other.coordinates).toEqual({ x: 1, y: 0 });
  });
  it('does not navigate on stale, archived or locked data', () => {
    expect(zoomTarget(node, { ...map, node_id: 14 }, 2, 1, cell)).toBeUndefined();
    for (const n of [{ ...building, status: 'archived' }, { ...building, parent_id: 20 },
      { ...building, actions: [{ code: 'open', allowed: false, reasons: [] }] },
      { ...building, type: 'BED' as const, details: { unlocked: false } }]) {
      expect(zoomTarget(node, { ...map, items: [n] }, 2, 1, cell)).toBeUndefined();
    }
  });
});
