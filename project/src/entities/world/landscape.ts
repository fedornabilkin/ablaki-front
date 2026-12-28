import { campsite, localPoint, tileAt, type AtlasTile } from './campAtlas';
import type { MapPoint } from './coordinates';
import { plotState, type PlotGrid, type PlotState } from './mapScene';
import type { Terrain, WorldNode } from './types';

export const landNames = ['Луг (травы)', 'Скалы (камень)', 'Песок', 'Озеро (вода)', 'Лес (древесина)', 'Глина'];
export const unknownNames: Partial<Record<WorldNode['type'], string>> = {
  WORLD: 'Неизведанная страна', COUNTRY: 'Неизведанный регион', REGION: 'Неизведанный город',
};
export function deposit(terrain: Terrain, p: MapPoint): number {
  const local = (n: number) => ((n + 2) % 5 + 5) % 5;
  return Number(terrain.tiles[local(p.y) * 5 + local(p.x)]);
}

// Stable integer mixing for decoration and continuous, unloaded background only.
// The authoritative deposit at a real settlement/campsite comes from its own map.
export function variation(x: number, y: number, root: number) {
  let n = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(root, 83492791);
  n = Math.imul(n ^ n >>> 16, 0x45d9f3b);
  return (n ^ n >>> 16) >>> 0;
}
export interface LandCell {
  material: number; light: number; state?: PlotState; owner?: number; surveyed?: number;
  veil?: number; seed: number; occupied: boolean; city: boolean;
}
const veilByType: Partial<Record<WorldNode['type'], number>> = { WORLD: 8, COUNTRY: 9, REGION: 11 };
export function landscapeCell(grid: PlotGrid, tiles: AtlasTile[] | undefined, parent: WorldNode, point: MapPoint,
  depth: number | undefined, occupied: boolean): LandCell {
  const tile = tiles?.length ? tileAt(tiles, point) : undefined;
  const node = tile?.node ?? parent;
  const state = plotState(grid, point);
  const local = tile ? localPoint(tile, point) : point;
  const seed = variation(local.x, local.y, tile ? node.id : node.root_id);
  const type = tile || depth === undefined ? node.type : (['WORLD', 'COUNTRY', 'REGION', 'SETTLEMENT'] as const)[depth];
  const city = type === 'SETTLEMENT';
  const terrain = tile?.map.terrain;
  const veil = occupied || state === 'discovered' ? undefined : veilByType[type];
  // Gaps have no entity, price or interaction. Larger patches extend the landscape while panning.
  const background = variation(Math.floor(point.x / 3), Math.floor(point.y / 3), node.root_id) % 12;
  const material = terrain ? deposit(terrain, local)
    : background < 6 ? 0 : background < 9 ? 4 : background - 8;
  const surveyed = terrain?.survey.find(([x, y]) => x === local.x && y === local.y)?.[2];
  const shade = state === 'open' || occupied ? 1 : state === 'discovered' ? .74 : .38;
  const light = veil === 8 ? .18 : veil !== undefined ? .5 : !state ? .32 : city && shade < .7 ? .58 : shade;
  return { material, light, state, surveyed, owner: tile && campsite(node) ? node.id : undefined, veil, seed, occupied, city };
}

// Across a camp boundary, the first surveyed side retains a tenth of the adjoining cell.
// A tie is resolved by stable node ID, independent of fetch or drawing order.
export function edgeShift(a: LandCell, b: LandCell) {
  if (!a.owner || !b.owner || a.owner === b.owner || a.material === b.material || !(a.surveyed || b.surveyed)) return 0;
  const first = a.surveyed ?? Infinity, second = b.surveyed ?? Infinity;
  return (first === second ? a.owner < b.owner : first < second) ? .1 : -.1;
}
