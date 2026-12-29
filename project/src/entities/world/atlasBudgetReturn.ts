import type { AtlasCamera } from './atlasCamera';
import { occupiesCell, type MapPoint } from './coordinates';
import { scenePoint, type AtlasTile } from './campAtlas';
import { withinMap } from './mapSelection';
import { accessible } from './mapZoom';
import type { WorldNode } from './types';

// A single return within the running app. Keep no DTO, quote, permission or balance in browser history.
interface BudgetReturn {
  position: number;
  address: string;
  node: number;
  owner: number;
  session: number;
  camera?: AtlasCamera;
  selection?: { point: MapPoint; object?: number };
}
const pending = new WeakMap<object, BudgetReturn>();

export function rememberBudgetReturn(router: object, saved: BudgetReturn) {
  pending.set(router, saved);
}

export function takeBudgetReturn(router: object, position: unknown, address: string, owner: number, session: number) {
  const saved = pending.get(router);
  pending.delete(router);
  if (saved && saved.position === position && saved.address === address && saved.owner === owner && saved.session === session) return saved;
}

// Resolve against the fresh authorised response. Never replay a command or an old price.
export function restoreSelection(tile: AtlasTile, saved: NonNullable<BudgetReturn['selection']>, ownProject: (node: WorldNode) => boolean) {
  if (saved.object) {
    const object = tile.map.items.find(n => n.id === saved.object && n.parent_id === tile.node.id);
    if (object && (accessible(object) || ownProject(object))) return { tile, object, points: [scenePoint(tile, object.coordinates)] };
    return;
  }
  const point = scenePoint(tile, saved.point);
  if (withinMap(point, tile.bounds) && !tile.map.items.some(n => occupiesCell(n, saved.point))) return { tile, points: [point] };
}
