import { occupiesCell, type MapPoint } from './coordinates';
import { accessible, conflicts } from './mapZoom';
import { withinMap } from './mapSelection';
import type { MapBounds, WorldMapData, WorldNode, WorldScreen } from './types';

export interface AtlasTile {
  page: WorldScreen;
  node: WorldNode;
  map: WorldMapData;
  bounds: MapBounds;
  offset: MapPoint;
  // A subdivision of a real map. No separate node ID, API page or permissions.
  survey?: { civic?: true; source: AtlasTile; path: MapPoint[]; level: number };
}

export const campsite = (node: WorldNode) => node.type === 'PLOT' && node.details.plot_kind === 'campsite';
export const standard = (b?: MapBounds) => b?.width === 5 && b.height === 5 && b.x === -2 && b.y === -2;
function validLayout(map: WorldMapData) {
  const b = map.bounds;
  return !!b && standard(b) && map.cells.every(p => withinMap(p, b)) && !conflicts(map).length;
}
const same = (a: MapPoint, b: MapPoint) => a.x === b.x && a.y === b.y;
const shift = <T extends MapPoint>(p: T, by: MapPoint): T => ({ ...p, x: p.x + by.x, y: p.y + by.y });
export const scenePoint = (tile: AtlasTile, p: MapPoint) => shift(p, tile.offset);
export const localPoint = (tile: AtlasTile, p: MapPoint) => ({ x: p.x - tile.offset.x, y: p.y - tile.offset.y });
export const tileAt = (tiles: AtlasTile[], p: MapPoint) => tiles.find(t => withinMap(p, t.bounds));

// Both supported transitions subdivide one parent cell into five steps per axis
// (50 m → 10 m in a settlement, 10 m → 2 m inside a campsite).
export function atlasLayer(parent: WorldNode, node: WorldNode) {
  if (node.parent_id !== parent.id || node.root_id !== parent.root_id || node.status !== 'active' || !accessible(node)) return false;
  if (parent.type === 'SETTLEMENT') return campsite(node);
  return campsite(parent) && (node.type === 'PLOT' || node.type === 'BUILDING');
}
export function shareSide(a: WorldNode, b: WorldNode) {
  return Math.abs(a.coordinates.x - b.coordinates.x) + Math.abs(a.coordinates.y - b.coordinates.y) === 1;
}

// Border vertices use the same corner convention as plotOutline.
export function sharedEdge(a: AtlasTile, b: AtlasTile) {
  const x = Math.max(a.bounds.x, b.bounds.x), y = Math.max(a.bounds.y, b.bounds.y);
  if (a.bounds.y === b.bounds.y && Math.abs(a.bounds.x - b.bounds.x) === 5) return [{ x, y }, { x, y: y + 5 }];
  if (a.bounds.x === b.bounds.x && Math.abs(a.bounds.y - b.bounds.y) === 5) return [{ x, y }, { x: x + 5, y }];
}

// A saved single-cell outline is equivalent to an implicit one-cell footprint.
export function single(n: WorldNode) {
  const { x, y } = n.coordinates;
  return !n.footprint?.length || n.footprint.every(p => p.x >= x && p.x <= x + 1 && p.y >= y && p.y <= y + 1);
}

export function atlasTile(page: WorldScreen, origin?: AtlasTile, expected?: WorldNode): AtlasTile | undefined {
  const node = page.navigation?.node, map = page.map;
  if (!node || !map?.bounds || map.node_id !== node.id) return;
  const offset = { x: 0, y: 0 };
  if (origin && expected) {
    const parent = origin.page.navigation?.breadcrumbs.at(-2);
    if (!parent || !atlasLayer(parent, node) || node.id !== expected.id || node.root_id !== origin.node.root_id || node.parent_id !== origin.node.parent_id
      || !same(node.coordinates, expected.coordinates) || node.type !== expected.type
      || !single(node) || !validLayout(map) || !standard(origin.map.bounds)) return;
    // Keep the first camp at (0, 0) even when a western neighbour arrives late.
    offset.x = (node.coordinates.x - origin.node.coordinates.x) * 5;
    offset.y = (node.coordinates.y - origin.node.coordinates.y) * 5;
  }
  return { page, node, map, offset, bounds: shift(map.bounds, offset) };
}

// Use the full access-filtered parent map. The sibling preview is capped at 20.
// Closed edge cells do not affect adjacency. Empty parent cells have no child map.
function layerIndex(parent: WorldNode, map: WorldMapData) {
  const places = new Map<string, WorldNode | null>();
  const polygons: WorldNode[] = [];
  const key = (x: number, y: number) => x + ',' + y;
  for (const n of map.items) {
    if (n.status === 'archived') continue;
    const k = key(n.coordinates.x, n.coordinates.y);
    if (!single(n)) polygons.push(n);
    places.set(k, places.has(k) ? null : n);
  }
  const eligible = (n: WorldNode) => {
    const { x, y } = n.coordinates;
    return places.get(key(x, y)) === n && single(n) && standard(n.map)
      && (!map.bounds || withinMap(n.coordinates, map.bounds))
      && !polygons.some(p => occupiesCell(p, n.coordinates));
  };
  function around(n: WorldNode) {
    const { x, y } = n.coordinates;
    const neighbours: WorldNode[] = [];
    let incompatible = false;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) {
      const other = places.get(key(x + dx, y + dy));
      if (other === null) incompatible = true;
      if (!other || !atlasLayer(parent, other)) continue;
      if (eligible(other)) neighbours.push(other);
      else incompatible = true;
    }
    return { neighbours, incompatible };
  }
  return { eligible, around };
}

export function neighbours(tile: AtlasTile, container: WorldScreen) {
  const { node } = tile;
  const parent = container.navigation?.node, map = container.map;
  if (!parent || !map || map.node_id !== parent.id || !atlasLayer(parent, node)) return { neighbours: [], incompatible: false };
  const index = layerIndex(parent, map);
  const current = map.items.find(n => n.id === node.id);
  if (!current || !atlasLayer(parent, current) || !same(current.coordinates, node.coordinates)
    || !index.eligible(current) || !single(node) || !validLayout(tile.map)) return { neighbours: [], incompatible: true };
  return index.around(current);
}

// Provide a reproducible entry point without assuming the two quick links are neighbours.
export function boundaryLink(parent: WorldNode, map: WorldMapData) {
  if (map.node_id !== parent.id || !(parent.type === 'SETTLEMENT' || campsite(parent))) return;
  const index = layerIndex(parent, map);
  const candidates = map.items.filter(n => atlasLayer(parent, n) && index.eligible(n));
  const score = (n: WorldNode) => Number(!!n.owned_by_me) + (n.details.plot_kind === 'garden' ? 4 : 0)
    + (n.details.shelter_instance_id || n.details.building_kind === 'shelter' ? 2 : 0);
  candidates.sort((a, b) => score(b) - score(a));
  for (const a of candidates) {
    const b = index.around(a).neighbours.sort((a, b) => score(b) - score(a))[0];
    if (b) return { to: '/world/atlas/' + a.id + '?edge=' + b.id, label: a.label + ' ↔ ' + b.label };
  }
}

// Reserve space before network responses. Only loaded rectangles are selectable.
export function atlasBounds(tile: AtlasTile): MapBounds {
  const { node, bounds } = tile;
  const parent = tile.page.navigation?.breadcrumbs.at(-2);
  // A multi-cell footprint has no single parent cell to subdivide for the surrounding terrain.
  if (!parent?.map || !atlasLayer(parent, node) || !single(node) || !standard(bounds) || !withinMap(node.coordinates, parent.map)) return bounds;
  const { x, y, width, height } = parent.map;
  return { x: (x - node.coordinates.x) * 5 - 2, y: (y - node.coordinates.y) * 5 - 2, width: width * 5, height: height * 5 };
}

// A read-only drawing model. Never copy prices, permissions or commands between camps.
export function drawAtlas(tiles: AtlasTile[], bounds?: MapBounds): WorldMapData {
  const origin = tiles[0];
  if (tiles.length === 1 && !bounds) return origin.map;
  return {
    node_id: origin.node.id, bounds: bounds ?? atlasBounds(origin), can_expand: false,
    cells: tiles.flatMap(t => t.map.cells.map(p => shift(p, t.offset))),
    equipment_cells: tiles.flatMap(t => (t.map.equipment_cells ?? []).map(p => shift(p, t.offset))),
    items: tiles.flatMap(t => t.map.items.map(n => ({
      ...n, coordinates: shift(n.coordinates, t.offset),
      footprint: n.footprint?.map(p => shift(p, t.offset)) ?? null,
    }))),
  };
}

// Decorative only. A virtual subdivision is never a separate camp or an entrance.
export function campSigns(tiles: AtlasTile[]) {
  const signs = new Map<string, MapPoint & { angle: number }>();
  const camps = tiles.filter(t => !t.survey && campsite(t.node) && t.node.status === 'active' &&
    accessible(t.node) && standard(t.map?.bounds) && t.node.id === t.map.node_id);
  for (const [i, a] of camps.entries()) for (const b of camps.slice(i + 1)) {
    if (a.node.id === b.node.id || a.node.root_id !== b.node.root_id || !sharedEdge(a,b)) continue;
    const x = (a.offset.x + b.offset.x) / 2, y = (a.offset.y + b.offset.y) / 2;
    signs.set(x + ':' + y, { x, y, angle: a.offset.x === b.offset.x ? -1 : 1 });
  }
  return [...signs.values()];
}

export function territory(tile?: AtlasTile) {
  if (!tile || tile.survey || !standard(tile.map?.bounds) || !accessible(tile.node) || tile.node.status !== 'active') return false;
  const parent = tile.page.navigation?.breadcrumbs.at(-2);
  return !!parent && parent.id === tile.node.parent_id && campsite(parent);
}

export function hasCentre(tile?: AtlasTile) {
  const origin = { x: 0, y: 0 };
  if (!tile || !territory(tile)) return false;
  // Old snapshots lack the field. Explicit null means the server found no safe binding.
  if (tile.map.centre_node_id !== undefined && (tile.map.centre_node_id !== tile.node.id ||
      !tile.map.cells.some(p => same(p, origin) && p.state === 'open'))) return false;
  return !tile.map.items.some(n => n.status !== 'archived' && occupiesCell(n, origin)) &&
    !tile.map.equipment_cells?.some(p => same(p, origin));
}
