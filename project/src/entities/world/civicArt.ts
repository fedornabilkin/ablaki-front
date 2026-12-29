import type { AtlasTile } from './campAtlas';
import type { MapPoint } from './coordinates';
import { civic } from './mapArt';
import { objectKind } from './mapScene';
import { accessible } from './mapZoom';
import { withinMap } from './mapSelection';
import type { PlacedWorldItem } from './types';

const furniture = new Map([
  ['classic-bed', 0], ['classic-anvil', 1], ['classic-furnace', 2], ['classic-bench', 3],
]);
const legacy = new Map([['Кровать', 0], ['Наковальня', 1], ['Плавильня', 2], ['Верстак', 3]]);
export function furnishing(item: PlacedWorldItem) {
  const index = item.map_art ? furniture.get(item.map_art) : legacy.get(item.name ?? '');
  return index === undefined ? undefined : civic[index];
}

// Pure scenery. Index from the top left of the local map, never from the viewport.
export function civicPlace(t: AtlasTile) {
  const parent = t.page?.navigation?.breadcrumbs?.at(-2);
  if (t.survey || parent?.type !== 'SETTLEMENT' || parent.id !== t.node.parent_id ||
      t.node.id !== t.map.node_id || t.node.status !== 'active' || !accessible(t.node)) return;
  const kind = objectKind(t.node);
  if (kind === 'square' || kind === 'market' || kind === 'dump') return { bounds: t.bounds, kind };
}

export const noticeBoardArt = 10;

export function civicCell(place: NonNullable<ReturnType<typeof civicPlace>>, p: MapPoint) {
  const { bounds: b, kind } = place;
  if (!withinMap(p, b)) return;
  const x = p.x - b.x - Math.floor(b.width / 2), y = p.y - b.y - Math.floor(b.height / 2);
  const a = Math.abs(x), d = Math.abs(y);
  const prop = (index: number, size: number, flip = false, dx = 0, dy = 0) => ({ index, size, flip, dx, dy, sprite: civic[index] });
  if (kind === 'square') {
    const decor = !a && !d ? prop(8, 186)
      : x === -1 && y === 1 ? prop(noticeBoardArt, 129)
      : (a === 2 && !d || !a && d === 2) ? prop(9, 112, d === 2)
      : a === 2 && d === 2 ? prop(11, 92, x === y) : undefined;
    return { paved: true, decor };
  }
  if (kind === 'market') {
    const paved = !a || !d;
    const decor = !paved ? prop(4 + ((x + 2 * y) % 3 + 3) % 3, 134, x > 0)
      : a + d === 2 ? prop(7, 86, y > 0) : undefined;
    return { paved, decor };
  }
  // Keep the scrap irregular, but in the same part of its diamond on every visit.
  const hash = Math.imul(x + 24, 73856093) ^ Math.imul(y + 17, 19349663);
  const seed = Math.imul(hash ^ (hash >>> 12), 16777619) >>> 0;
  const index = 12 + ((seed >>> 9) & 3);
  const dx = (seed >>> 12) % 57 - 28, dy = (seed >>> 20) % 31 - 15;
  return { paved: false, decor: seed % 7 === 0 ? undefined : prop(index, 90 + seed % 58, !!(seed & 64), dx, dy) };
}
