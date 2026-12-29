import { explorationPredecessors, mapPurchase, quotedCellPrice, requiredExplorerLevel } from './mapSelection';
import { occupiesCell, type MapPoint } from './coordinates';
import { localPoint, type AtlasTile } from './campAtlas';
import { accessible } from './mapZoom';
import type { WorldMapData } from './types';

export const indexOfPoint = (p: MapPoint) => 12 + p.x + 5 * p.y;
export const gridPoint = (i: number) => ({ x: i % 5 - 2, y: Math.floor(i / 5) - 2 });
const same = (a: MapPoint, b: MapPoint) => a.x === b.x && a.y === b.y;
export function childGrid(map: WorldMapData, path: MapPoint[]) {
  const survey = map.exploration?.survey;
  if (!survey || path.length === 0 || survey.level + path.length > 7) return;
  const block = survey.maps.find(m => same(m, path[0]));
  if (!block || path.length === 1) return block?.grid;
  const index = indexOfPoint(path[1]);
  if (block.grid[index] !== '2') return;
  return block.below.find(child => child.index === index)?.grid ?? '2'.repeat(25);
}

export function cellStatus(map: WorldMapData, path: MapPoint[], p: MapPoint) {
  if (!path.length) return map.cells.find(c => same(c, p))?.state ?? 'closed';
  return (['closed', 'discovered', 'open'] as const)[Number(childGrid(map, path)?.[indexOfPoint(p)])];
}

export function explorationHint(map: WorldMapData, path: MapPoint[], point: MapPoint) {
  const rule = map.exploration;
  if (!map.can_expand || !rule?.allowed) return rule?.reason || 'Нет прав на исследование.';
  const level = rule.survey && rule.survey.level + path.length;
  if (level === 5) {
    const blocked = rule.survey?.blocked.find(b => same(point, b));
    if (blocked) return blocked.reason;
  } else {
    for (const p of explorationPredecessors(point)) {
      const state = cellStatus(map, path, p);
      if (level === 6 && state === 'discovered') continue;
      if (state !== 'open') return 'Сначала ' + (level === 6 ? 'исследуйте' : 'приобретите') + ' клетку (' + p.x + ', ' + p.y + ') со стороны центра.';
    }
  }
  const required = requiredExplorerLevel(point);
  return rule.level < required && !rule.elixir_quantity ? 'Нужен уровень исследователя ' + required + ' или эликсир исследователя.' : '';
}

// Project only an authorised survey from the existing snapshot. Occupied cells
// always defer to the real child, even if its map is private or still loading.
export function surveyTile(parent: AtlasTile, offset: MapPoint): AtlasTile | undefined {
  const source = parent.survey?.source ?? parent;
  const { node, page, map } = source;
  const rule = map.exploration;
  if (!rule?.allowed || !rule.survey || !map.can_expand || !node.owned_by_me ||
      node.status !== 'active' || !accessible(node) || !page.capabilities?.world_write) return;
  const point = localPoint(parent, { x: offset.x / 5, y: offset.y / 5 });
  if (!parent.map.cells.some(c => same(c, point) && (c.state === 'open' || c.state === 'discovered')) ||
      parent.map.items.some(n => n.status !== 'archived' && occupiesCell(n, point))) return;
  const path = [...(parent.survey?.path ?? []), point];
  const grid = childGrid(map, path);
  if (!grid) return;
  const cells: WorldMapData['cells'] = [];
  for (let i = 0; i < grid.length; ++i) {
    if (grid[i] !== '0') cells.push({ ...gridPoint(i), state: grid[i] === '2' ? 'open' : 'discovered' });
  }
  const bounds = { width: 5, height: 5, x: -2, y: -2 };
  return {
    node, page, offset: { x: offset.x, y: offset.y },
    map: { node_id: node.id, items: [], cells, bounds, can_expand: false },
    bounds: { ...bounds, x: offset.x - 2, y: offset.y - 2 },
    survey: { source, path, level: rule.survey.level + path.length },
  };
}

// The camera can look at the inherited ground, never at a second map or its contents.
export function wildPreview(parent: AtlasTile, offset: MapPoint) {
  const { node, page, map } = parent;
  if (parent.survey || map.exploration?.survey?.level !== 5 || !map.exploration.allowed ||
      !map.can_expand || !node.owned_by_me || node.status !== 'active' || !accessible(node) || !page.capabilities?.world_write) return false;
  const p = localPoint(parent, { x: offset.x / 5, y: offset.y / 5 });
  return Math.max(Math.abs(p.x), Math.abs(p.y)) <= 2 && !map.cells.some(c => same(c, p)) &&
    !map.items.some(n => n.status !== 'archived' && occupiesCell(n, p)) && !map.equipment_cells?.some(c => same(c, p));
}

// Single-cell display only. A missing yard offer must never fall back to a ring tariff.
export function territoryOffer(map: WorldMapData, path: MapPoint[], p: MapPoint): { price: string; known?: number } | undefined {
  const survey = map.exploration?.survey;
  if (!map.can_expand || map.exploration?.allowed === false) return;
  if (!survey) {
    if (path.length || !map.pricing) return;
    const price = quotedCellPrice(map, p) ?? mapPurchase(map.pricing, [p]).total;
    return { price };
  }
  if (survey.level === 6 && survey.included && !path.length) return { price: '0.0000' };
  if (survey.level !== 5 || path.length > 1 || Math.max(Math.abs(p.x), Math.abs(p.y)) > 2) return;
  const offer = survey.maps.find(m => same(m, path[0] ?? p))?.offer;
  if (!offer) return;
  return path.length ? { price: offer.parts[indexOfPoint(p)] } : { price: offer.remaining, known: offer.known };
}
