import { marketSites } from './marketStalls';
import { localPoint, standard, type AtlasTile } from './campAtlas';
import { occupiesCell, type MapPoint } from './coordinates';
import { civic, court, templateArt, workshop } from './mapArt';
import { objectKind } from './mapScene';
import { accessible } from './mapZoom';
import { withinMap } from './mapSelection';
import type { PlacedWorldItem } from './types';

const furniture = new Map([
  ['classic-bed', civic[0]], ['classic-anvil', civic[1]], ['classic-furnace', civic[2]], ['classic-bench', civic[3]],
  ['classic-table', workshop[12]], ['classic-alchemy', workshop[5]], ['classic-campfire', templateArt('fire')],
]);
const legacy = new Map([
  ['Кровать', 'classic-bed'], ['Наковальня', 'classic-anvil'], ['Плавильня', 'classic-furnace'], ['Верстак', 'classic-bench'],
  ['Стол', 'classic-table'], ['Алхимический стол', 'classic-alchemy'], ['Костёр', 'classic-campfire'], ['Костер', 'classic-campfire'],
]);
export function furnishing(item: PlacedWorldItem) {
  return furniture.get(item.map_art ?? legacy.get(item.name ?? '') ?? '');
}

export const service = {
  forum: { label: 'Форум', title: 'Доска объявлений' },
  market: { label: 'Рынок', title: 'Торговый прилавок' },
  kitchen: { label: 'Столовая', title: 'Обеденный стол' },
  workshop: { label: 'Мастерская', title: 'Рабочее место' },
};
type Service = keyof typeof service;

export function civicPlace(t: AtlasTile) {
  const parent = t.page?.navigation?.breadcrumbs?.at(-2);
  if ((t.survey && !t.survey.civic) || parent?.id !== t.node.parent_id ||
      t.node.id !== t.map.node_id || t.node.status !== 'active' || !accessible(t.node)) return;
  const kind = objectKind(t.node);
  const parcel = t.survey?.path[0];
  const allows = (feature: string) => !!t.node.extensions?.includes(feature);
  if (parent?.type === 'SETTLEMENT' && (kind === 'square' || kind === 'market' || kind === 'dump')) {
    const map = t.survey?.source.map ?? t.map;
    const sites = kind === 'market' ? marketSites(p => !map.items?.some(n => n.status !== 'archived' && occupiesCell(n, p))
      && !map.equipment_cells?.some(c => c.x === p.x && c.y === p.y)) : undefined;
    return { bounds: t.bounds, kind, parcel, sites, interactive: kind === 'square' || allows('market') || !!t.node.publicMap };
  }
  if (parent?.type === 'PLOT' && !t.survey &&
    (kind === 'kitchen' && allows('kitchen') || kind === 'market' && allows('market') || allows('public_workspace'))) {
    return { bounds: t.bounds, kind: allows('public_workspace') ? 'workshop' : kind,
      parcel: { x: 0, y: 0 }, interactive: true,
      bench: t.map.equipment_cells?.find(item => furnishing(item) === civic[3]) };
  }
}

// A city's plaza and market have no writable child map for each paving stone.
// This closer view shares the existing service and never masks a real child.
export function civicTile(parent: AtlasTile, offset: MapPoint): AtlasTile | undefined {
  if (parent.survey || !standard(parent.map.bounds) || parent.map.exploration?.survey ||
      parent.page.navigation?.breadcrumbs.at(-2)?.type !== 'SETTLEMENT' || !civicPlace(parent)) return;
  const point = localPoint(parent, { x: offset.x / 5, y: offset.y / 5 });
  if (!withinMap(point, parent.map.bounds!) ||
      parent.map.items.some(n => n.status !== 'archived' && occupiesCell(n, point)) ||
      parent.map.equipment_cells?.some(c => c.x === point.x && c.y === point.y)) return;
  const bounds = { width: 5, height: 5, x: -2, y: -2 };
  return {
    node: parent.node, page: parent.page, offset: { x: offset.x, y: offset.y },
    map: { node_id: parent.node.id, items: [], cells: [], bounds, can_expand: false },
    bounds: { ...bounds, x: offset.x - 2, y: offset.y - 2 },
    survey: { civic: true, source: parent, path: [point], level: parent.page.navigation.breadcrumbs.length + 1 },
  };
}

export const noticeBoardArt = 10;

export function civicCell(place: NonNullable<ReturnType<typeof civicPlace>>, p: MapPoint) {
  const { bounds: b, kind } = place;
  if (!withinMap(p, b)) return;
  const x = p.x - b.x - Math.floor(b.width / 2), y = p.y - b.y - Math.floor(b.height / 2);
  const a = Math.abs(x), d = Math.abs(y);
  const prop = (index: number, size: number, flip = false, dx = 0, dy = 0, action?: Service, detail?: number) =>
    ({ stall: undefined as import('./marketStalls').Stall | undefined, index, size, flip, dx, dy, action: place.interactive ? action : undefined,
      sprite: detail === undefined ? civic[index] : court[detail] });
  const parcel = place.parcel;
  const stall = place.sites?.get((parcel?.x ?? x) + ',' + (parcel?.y ?? y));
  const stand = (index: number, size: number, flip: boolean) => ({ ...prop(index, size, flip, 0, 0, 'market'), stall });
  if (parcel) {
    const centre = !a && !d;
    const corner = a === 2 && d === 2;
    const main = !parcel.x && !parcel.y;
    const lane = Math.abs(parcel.x) + Math.abs(parcel.y);
    const side = (parcel.x + 2 * parcel.y) % 2 ? -1 : 1;
    if (kind === 'square') {
      const board = parcel.x === -1 && parcel.y === 1;
      const decor = main && centre ? prop(8, 205)
        : board && centre ? prop(noticeBoardArt, 193, false, 0, 0, 'forum', 2)
        : main && a + d === 2 && (!a || !d) ? prop(9, 140, !a)
        : main && corner && x === y ? prop(11, 103)
        : lane === 1 && x === side && y === -side ? prop(11, 115)
        : lane === 2 && a === 1 && !y && !board ? prop(9, 122, x < 0)
        : lane >= 3 && centre ? prop(11, 152) : undefined;
      return { paved: true, decor };
    }
    if (kind === 'market') {
      const decor = main && centre ? prop(4, 202, false, 0, 0, 'market', 3)
        : main && corner && x !== y ? prop(x < 0 ? 5 : 6, 152, x > 0)
        : stall && centre ? stand(4 + (lane + side) % 3, 188, side < 0)
        : lane > 1 && centre ? prop(7, 100)
        : lane !== 1 && x === side && !y ? prop(7, 93)
        : lane === 1 && a === 1 && y === side ? prop(11, 126) : undefined;
      const edge = Math.max(Math.abs(parcel.x * 5 + x), Math.abs(parcel.y * 5 + y));
      return { paved: edge < 11 || !a || !d, decor };
    }
    if (kind === 'kitchen' || kind === 'workshop') {
      const decor = x === 1 && !y ? (kind === 'kitchen' ? prop(1, 172, false, 0, 0, 'kitchen', 1)
        : place.bench ? undefined : prop(3, 153, false, 0, 0, 'workshop')) : corner ? prop(11, 91)
        : x === -1 && d === 1 ? prop(9, 106, y > 0) : undefined;
      return { paved: a < 2 && d < 2, decor };
    }
  }
  if (kind === 'square') {
    const decor = !a && !d ? prop(8, 186)
      : x === -1 && y === 1 ? prop(noticeBoardArt, 129, false, 0, 0, 'forum')
      : (a === 2 && !d || !a && d === 2) ? prop(9, 112, d === 2)
      : a === 2 && d === 2 ? prop(11, 92, x === y) : undefined;
    return { paved: true, decor };
  }
  if (kind === 'market') {
    const paved = !a || !d;
    const decor = !paved && stall ? stand(4 + ((x + 2 * y) % 3 + 3) % 3, 134, x > 0)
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
