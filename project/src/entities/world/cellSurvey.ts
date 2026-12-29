import { explorationPredecessors, requiredExplorerLevel } from './mapSelection';
import type { MapPoint } from './coordinates';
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
  return block.below.find(child => child.index === index)?.grid ?? '1'.repeat(25);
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
