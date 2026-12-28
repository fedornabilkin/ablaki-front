import type { MapPoint } from './coordinates';
import type { WorldNode } from './types';

export type PreviewLevel = 'world' | 'country' | 'region' | 'city' | 'camp' | 'shop';
export type Layout = 'yard' | 'edge';
type Place = { id: number; name: string; icon: string; kind: string; description: string; next?: PreviewLevel };

export const levels: Record<PreviewLevel, { title: string; parent?: PreviewLevel; kind: string }> = {
  world: { title: 'Аблаки', kind: 'Мир' },
  country: { title: 'Северия', kind: 'Страна', parent: 'world' },
  region: { title: 'Северный край', kind: 'Регион', parent: 'country' },
  city: { title: 'Североград', kind: 'Город', parent: 'region' },
  camp: { title: 'Сосны', kind: 'Стоянка', parent: 'city' },
  shop: { title: 'Мастерская', kind: 'Постройка', parent: 'camp' },
};

const camp: Place[] = [
  { id: 1, name: 'Мастерская', icon: 'hammer', kind: 'workshop-building', next: 'shop', description: 'Строительство на паузе' },
  { id: 2, name: 'Шалаш', icon: 'tent', kind: 'shelter', description: 'Укрытие для ночлега' },
  { id: 3, name: 'Склад', icon: 'cubes', kind: 'warehouse', description: 'Хранение материалов' },
  { id: 4, name: 'Огород', icon: 'carrot', kind: 'garden', description: 'Участок для посадки' },
];
const layouts = {
  yard: [[0, 0], [-1, -1], [1, 1], [1, -1]],
  edge: [[-1, 1], [0, -2], [2, 0], [-1, -1]],
} as const;
const overview: Record<Exclude<PreviewLevel, 'camp'>, Place[]> = {
  world: [{ id: 5, name: 'Северия', icon: 'flag', kind: 'country', next: 'country', description: 'Страна' }],
  country: [{ id: 6, name: 'Северный край', icon: 'mountain', kind: 'region', next: 'region', description: 'Регион' }],
  region: [{ id: 7, name: 'Североград', icon: 'city', kind: 'city', next: 'city', description: 'Город' }],
  city: [{ id: 8, name: 'Сосны', icon: 'tent', kind: 'camp', next: 'camp', description: 'Ваша стоянка' }],
  shop: [{ id: 9, name: 'Каркас', icon: 'hammer', kind: 'frame', description: 'Строительство на паузе' }],
};

// Local display records only. Never pass these IDs to the game store or command API.
export function previewPlaces(level: PreviewLevel, layout: Layout) {
  const places = level === 'camp' ? camp : overview[level];
  return places.map((place, i) => {
    const [x, y] = level === 'camp' ? layouts[layout][i] : [0, 0];
    const type = place.kind === 'city' ? 'SETTLEMENT' : place.kind === 'region' || place.kind === 'country' ? 'REGION'
      : ['camp', 'garden'].includes(place.kind) ? 'PLOT' : 'BUILDING';
    const node: WorldNode = {
      id: place.id, type, name: place.name, label: place.name, coordinates: { x, y },
      code: place.kind, status: place.id === 1 || level === 'shop' ? 'constructing' : 'active',
      root_id: 1, parent_id: null, visibility: 'public', child_count: 0, descendant_count: 0, population_total: 0,
      revision: 1, portable: false, owned_by_me: false, footprint: null, actions: [],
      permissions: { storage: false, administer: false, manage: false },
      details: { building_kind: place.kind, plot_kind: place.kind === 'camp' ? 'campsite' : place.kind },
    };
    return { ...place, node };
  });
}
export function previewCells(level: PreviewLevel) {
  const cells = [];
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
    const edge = level === 'camp' && Math.abs(x) === 2 && Math.abs(y) === 2;
    if (edge && x < 0) continue;
    cells.push({ x, y, state: edge ? 'discovered' as const : 'open' as const });
  }
  return cells;
}

export function zoomTarget(level: PreviewLevel, layout: Layout, zoom: number, direction: number, point?: MapPoint) {
  if (direction < 0 && zoom <= .65) return levels[level].parent;
  if (direction > 0 && zoom >= 1.8 && point) {
    return previewPlaces(level, layout).find(({ node: { coordinates: p } }) => point.x === p.x && point.y === p.y)?.next;
  }
}
