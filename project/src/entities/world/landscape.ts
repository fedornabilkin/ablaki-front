import { campsite, localPoint, tileAt, type AtlasTile } from './campAtlas';
import type { MapPoint } from './coordinates';
import { objectKind, plotState, type PlotGrid, type PlotState } from './mapScene';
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
  level: number; veil?: number; seed: number; occupied: boolean; city: boolean;
}
// These levels select artwork only. The address and scale always use the actual tree.
function artLevel(node: WorldNode) {
  switch (node.type) {
    case 'WORLD': return 0;
    case 'COUNTRY': return 1;
    case 'REGION': return 2;
    case 'SETTLEMENT': return 3;
    case 'PLOT': return objectKind(node) === 'garden' ? 5 : 4;
    case 'BUILDING': return 5;
    default: return 6;
  }
}

export function landscapeLayer(tiles: AtlasTile[] | undefined, depth?: number, node?: WorldNode) {
  const levels = tiles?.length ? tiles.map(t => t.survey ? t.survey.level - 1 : artLevel(t.node)) : [depth ?? (node ? artLevel(node) : 4)];
  const sky = levels.some(l => l <= 2), plants = levels.some(l => l >= 3 && l <= 5);
  // A gap between incompatible branches has no known type. Paint just the ground.
  const gap = levels.every(l => l === levels[0]) ? levels[0] : 6;
  const textures = sky ? (plants ? 'both' : 'sky') : (plants ? 'plants' : 'ground');
  return { gap, textures } as const;
}

const veilByLevel = [8, 9, 11]; // darkness, clouds, fog
export function landscapeCell(grid: PlotGrid, tiles: AtlasTile[] | undefined, parent: WorldNode, point: MapPoint,
  gapLevel: number | undefined, occupied: boolean, inherited?: number): LandCell {
  const tile = tiles?.length ? tileAt(tiles, point) : undefined;
  const node = tile?.node ?? parent;
  const state = plotState(grid, point);
  const local = tile ? localPoint(tile, point) : point;
  const seed = variation(local.x, local.y, tile ? node.id : node.root_id);
  const level = tile?.survey ? tile.survey.level - 1 : tile ? artLevel(node) : gapLevel ?? artLevel(parent);
  const city = level === 3;
  const terrain = tile?.map.terrain;
  const veil = occupied || state === 'discovered' ? undefined : veilByLevel[level];
  // Gaps have no entity, price or interaction. Larger patches extend the landscape while panning.
  // Sample the SAME city address at every zoom, including uncharted terrain.
  const span = 5 ** Math.max(0, level - 3);
  const background = variation(Math.floor((point.x / span + 1.5) / 3), Math.floor((point.y / span + 1.5) / 3), node.root_id) % 12;
  const material = terrain ? deposit(terrain, local)
    : inherited ?? (background < 6 ? 0 : background < 9 ? 4 : background - 8);
  const surveyed = terrain?.survey.find(([x, y]) => x === local.x && y === local.y)?.[2];
  const interior = level >= 5;
  const shade = state === 'open' || occupied ? 1 : state === 'discovered' ? .81 : interior ? .62 : .45;
  const light = veil === 8 ? .18 : veil !== undefined ? .5 : level >= 4 && (!state || state === 'closed') ? 1 : !state ? (interior ? .57 : .43) : city && shade < .7 ? .65 : shade;
  return { level, material, light, state, surveyed, owner: tile && campsite(node) ? node.id : undefined, veil, seed, occupied, city };
}

// Across a camp boundary, the first surveyed side retains a tenth of the adjoining cell.
// A tie is resolved by stable node ID, independent of fetch or drawing order.
export function edgeShift(a: LandCell, b: LandCell) {
  if (!a.owner || !b.owner || a.owner === b.owner || a.material === b.material || !(a.surveyed || b.surveyed)) return 0;
  const first = a.surveyed ?? Infinity, second = b.surveyed ?? Infinity;
  return (first === second ? a.owner < b.owner : first < second) ? .1 : -.1;
}

// A missing block has no own permissions or content. Painting uses the closest
// cached ancestor only, including through multiple unloaded levels.
export function inheritedGround(geography: AtlasTile[] | undefined, depth?: number) {
  // A settlement can be directly below a region at depth 1.
  const sources = new Map<string, Terrain>();
  for (const tile of geography ?? []) {
    const d = (tile.page.navigation?.breadcrumbs.length ?? 0) - 1;
    if (tile.map.terrain && depth && d < depth && d >= 2)
      sources.set(d + '/' + tile.offset.x + '/' + tile.offset.y, tile.map.terrain);
  }
  return (point: MapPoint) => {
    if (!depth || !sources.size) return;
    let { x, y } = point;
    for (let d = depth - 1; d >= 2; --d) {
      x = Math.floor((x + 2) / 5);
      y = Math.floor((y + 2) / 5);
      const ox = 5 * Math.floor((x + 2) / 5), oy = 5 * Math.floor((y + 2) / 5);
      const terrain = sources.get(d + '/' + ox + '/' + oy);
      if (terrain) return deposit(terrain, { x: x - ox, y: y - oy });
    }
  };
}

export type Foliage = 'none' | 'small' | 'sparse' | 'wild';
export function foliage(a: LandCell, depth: number): Foliage {
  if (a.occupied || a.veil !== undefined || depth >= 6) return 'none';
  // A gap alongside an interior has no region in the scene grid. Continue
  // the wild cover of its unsurveyed 5×5 parent, never inside a known map.
  if (depth === 5) return a.state ? 'small' : 'wild';
  return depth === 4 && (!a.state || a.state === 'closed') ? 'wild' : 'sparse';
}
