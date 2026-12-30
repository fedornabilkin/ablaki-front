import { occupiesCell, type MapPoint } from './coordinates';
import type { WorldMapData, WorldNode } from './types';

// The read-only projection carries no purchase or unlock state.
export function lockedBed(node: WorldNode): boolean {
  return node.type === 'BED' && !node.publicMap && !node.details.unlocked;
}

export function accessible(node: WorldNode): boolean {
  return node.status !== 'archived' && !lockedBed(node)
    && !node.actions?.some(action => action.code === 'open' && !action.allowed);
}

export function zoomTarget(node: WorldNode, map: WorldMapData, zoom: number, direction: number, point?: MapPoint): number | undefined {
  if (map.node_id !== node.id) return;
  if (direction < 0 && zoom <= .65) return node.parent_id ?? undefined;
  if (!point || direction <= 0 || zoom < 1.8) return;
  const hits = map.items.filter(n => n.status !== 'archived' && occupiesCell(n, point));
  if (hits.length !== 1 || !accessible(hits[0]) || hits[0].parent_id !== node.id) return;
  if (map.equipment_cells?.some(p => p.x === point.x && p.y === point.y)) return;
  return hits[0].id;
}

// Report the original coordinates without correcting or hiding server data in the viewer.
export function conflicts(map: WorldMapData): string[] {
  if (!map.bounds) return [];
  const b = map.bounds;
  const taken = new Set<string>(), issues = new Set<string>();
  function add(x: number, y: number) {
    const key = x + ', ' + y;
    if (taken.has(key) || x < b.x || y < b.y || x >= b.x + b.width || y >= b.y + b.height) issues.add(key);
    taken.add(key);
  }
  for (const { x, y } of map.equipment_cells ?? []) add(x, y);
  for (const n of map.items) {
    if (n.status === 'archived') continue;
    add(n.coordinates.x, n.coordinates.y);
    if (!n.footprint?.length) continue;
    for (const v of n.footprint) {
      if (v.x < b.x || v.y < b.y || v.x > b.x + b.width || v.y > b.y + b.height) issues.add(v.x + ', ' + v.y);
    }
    // The backend limits footprints to 50 × 50, while the parent can span millions of cells.
    const endX = Math.max(...n.footprint.map(v => v.x)), endY = Math.max(...n.footprint.map(v => v.y));
    if (endX - n.coordinates.x > 50 || endY - n.coordinates.y > 50) {
      issues.add(n.coordinates.x + ', ' + n.coordinates.y);
      continue;
    }
    for (let x = n.coordinates.x; x < endX; ++x) for (let y = n.coordinates.y; y < endY; ++y) {
      if ((x !== n.coordinates.x || y !== n.coordinates.y) && occupiesCell(n, { x, y })) add(x, y);
    }
  }
  return [...issues];
}
