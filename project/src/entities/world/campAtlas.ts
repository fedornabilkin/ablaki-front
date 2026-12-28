import { occupiesCell, type MapPoint } from './coordinates';
import { conflicts } from './mapZoom';
import { withinMap } from './mapSelection';
import type { MapBounds, WorldMapData, WorldNode, WorldScreen } from './types';

export interface AtlasTile {
  page: WorldScreen;
  node: WorldNode;
  map: WorldMapData;
  bounds: MapBounds;
  offset: MapPoint;
}

export const campsite = (node: WorldNode) => node.type === 'PLOT' && node.details.plot_kind === 'campsite';
const standard = (b?: MapBounds) => b?.width === 5 && b.height === 5 && b.x === -2 && b.y === -2;
function validLayout(map: WorldMapData) {
  const b = map.bounds;
  return !!b && standard(b) && map.cells.every(p => withinMap(p, b)) && !conflicts(map).length;
}
const same = (a: MapPoint, b: MapPoint) => a.x === b.x && a.y === b.y;
const shift = <T extends MapPoint>(p: T, by: MapPoint): T => ({ ...p, x: p.x + by.x, y: p.y + by.y });
export const scenePoint = (tile: AtlasTile, p: MapPoint) => shift(p, tile.offset);
export const localPoint = (tile: AtlasTile, p: MapPoint) => ({ x: p.x - tile.offset.x, y: p.y - tile.offset.y });
export const tileAt = (tiles: AtlasTile[], p: MapPoint) => tiles.find(t => withinMap(p, t.bounds));

export function atlasTile(page: WorldScreen, origin?: AtlasTile, expected?: WorldNode): AtlasTile | undefined {
  const node = page.navigation?.node, map = page.map;
  if (!node || !map?.bounds || map.node_id !== node.id) return;
  const offset = { x: 0, y: 0 };
  if (origin && expected) {
    if (node.id !== expected.id || node.root_id !== origin.node.root_id || node.parent_id !== origin.node.parent_id
      || !same(node.coordinates, expected.coordinates) || !campsite(node) || node.status !== 'active'
      || node.footprint?.length || !validLayout(map) || !standard(origin.map.bounds)) return;
    // Keep the first camp at (0, 0) even when a western neighbour arrives late.
    offset.x = (node.coordinates.x - origin.node.coordinates.x) * 5;
    offset.y = (node.coordinates.y - origin.node.coordinates.y) * 5;
  }
  return { page, node, map, offset, bounds: shift(map.bounds, offset) };
}

// Use the full access-filtered parent map. The sibling preview is capped at 20.
export function neighbours(tile: AtlasTile, settlement: WorldScreen) {
  const { node } = tile;
  const parent = settlement.navigation?.node;
  const items = settlement.map?.items.filter(n => n.status !== 'archived') ?? [];
  const neighbours: WorldNode[] = [];
  let incompatible = false;
  if (campsite(node) && node.status === 'active' && parent?.type === 'SETTLEMENT' && parent.id === node.parent_id
    && parent.root_id === node.root_id && settlement.map?.node_id === parent.id) {
    const current = items.find(n => n.id === node.id);
    if (!current || !same(current.coordinates, node.coordinates) || !validLayout(tile.map) || !standard(current.map) || current.footprint?.length) return { neighbours, incompatible: true };
    const single = (n: WorldNode) => !n.footprint?.length && (!parent.map || withinMap(n.coordinates, parent.map))
      && !items.some(other => other.id !== n.id && occupiesCell(other, n.coordinates));
    for (const other of items) {
      if (!campsite(other) || other.status !== 'active' || other.parent_id !== parent.id || other.root_id !== node.root_id) continue;
      const a = node.coordinates, b = other.coordinates;
      if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) continue;
      if (!standard(other.map) || !single(node) || !single(other)) incompatible = true;
      else neighbours.push(other);
    }
  }
  return { neighbours, incompatible };
}

// Reserve space before network responses. Only loaded rectangles are selectable.
export function atlasBounds(tile: AtlasTile): MapBounds {
  const { node, bounds } = tile;
  const city = tile.page.navigation?.breadcrumbs.at(-2);
  if (!campsite(node) || !standard(bounds) || city?.type !== 'SETTLEMENT' || !city.map || !withinMap(node.coordinates, city.map)) return bounds;
  const { x, y, width, height } = city.map;
  return { x: (x - node.coordinates.x) * 5 - 2, y: (y - node.coordinates.y) * 5 - 2, width: width * 5, height: height * 5 };
}

// A read-only drawing model. Never copy prices, permissions or commands between camps.
export function drawAtlas(tiles: AtlasTile[]): WorldMapData {
  const origin = tiles[0];
  if (tiles.length === 1) return origin.map;
  return {
    node_id: origin.node.id, bounds: atlasBounds(origin), can_expand: false,
    cells: tiles.flatMap(t => t.map.cells.map(p => shift(p, t.offset))),
    equipment_cells: tiles.flatMap(t => (t.map.equipment_cells ?? []).map(p => shift(p, t.offset))),
    items: tiles.flatMap(t => t.map.items.map(n => ({
      ...n, coordinates: shift(n.coordinates, t.offset),
      footprint: n.footprint?.map(p => shift(p, t.offset)) ?? null,
    }))),
  };
}
