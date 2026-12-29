import { occupiesCell, type MapPoint } from './coordinates';
import { rowHeight, spacing, type View } from './mapScene';
import type { MapBounds, WorldMapData, WorldNode } from './types';
import { single, standard, type AtlasTile } from './campAtlas';
import { withinMap } from './mapSelection';
import { accessible } from './mapZoom';

export interface AtlasSpace {
  root: WorldNode;
  entry: number;
  last: number;
  depthLimit?: number;
  campSide?: 'city' | 'camp';
  inset: number;
  minZoom: number;
  maxZoom: number;
  limit: (view: View) => View;
}
export interface AtlasLevel {
  depth: number;
  tiles: AtlasTile[];
  map: WorldMapData;
  bounds: MapBounds;
}
export interface CameraFrame { view: View; zoom: number; pivot?: MapPoint; track: boolean }
export interface Address { depth: number; x: number; y: number }
// The country template may start off-centre to keep the regional distances.
// Centre only its rendered block. API coordinates, bounds and actions stay local.
export function atlasGrid(node: WorldNode, bounds = node.map) {
  if (!bounds || !node.map || bounds.x !== node.map.x || bounds.y !== node.map.y ||
    bounds.width !== node.map.width || bounds.height !== node.map.height) return false;
  return standard(bounds) || (node.type === 'COUNTRY' && bounds.width === 5 && bounds.height === 5 &&
    [bounds.x, bounds.y].every(n => Number.isInteger(n) && n >= -4 && n <= 0));
}

function originShift(node: WorldNode) {
  const b = node.map;
  return node.type === 'COUNTRY' && b ? { x: b.x + 2, y: b.y + 2 } : { x: 0, y: 0 };
}

// Logical atlas coordinates, independent of the physical distance and travel API.
// Every parent cell is a 5 × 5 block whose centre is at 5 * parent.
export function address(path: WorldNode[]): Address {
  let x = 0, y = 0;
  for (let i = 1; i < path.length; ++i) {
    const shift = originShift(path[i - 1]);
    x = (x + path[i].coordinates.x - shift.x) * 5;
    y = (y + path[i].coordinates.y - shift.y) * 5;
  }
  return { depth: path.length - 1, x, y };
}

export function levelBounds(root: WorldNode, depth: number): MapBounds {
  const b = root.map!, scale = 5 ** depth, half = (scale - 1) / 2;
  return { x: b.x * scale - half, y: b.y * scale - half, width: b.width * scale, height: b.height * scale };
}

export function placeTile(tile: AtlasTile) {
  const centre = address(tile.page.navigation!.breadcrumbs);
  const shift = originShift(tile.node);
  const x = centre.x - shift.x, y = centre.y - shift.y;
  return { ...tile, offset: { x, y }, bounds: { ...tile.bounds, x: x + tile.bounds.x, y: y + tile.bounds.y } };
}

// The origin is the centre of cell (0,0) in every projected layer.
export const atlasOrigin = { minX: 0, maxY: 0 };
export function inLayer(p: MapPoint, factor: number) {
  return { x: (p.x - spacing / 2) * factor + spacing / 2, y: (p.y - rowHeight / 2) * factor + rowHeight / 2 };
}
export function layerView(view: View, factor: number): View {
  return { ...inLayer(view, factor), width: view.width * factor, height: view.height * factor };
}
export function unproject(p: MapPoint) {
  const sum = p.x / spacing - .5, difference = .5 - p.y / rowHeight;
  return { x: (sum - difference) / 2, y: (sum + difference) / 2 };
}
export function atPivot(view: View, pivot = { x: .5, y: .5 }) {
  return unproject({ x: view.x + pivot.x * view.width, y: view.y + pivot.y * view.height });
}

export function atlasSpace(path: WorldNode[]): AtlasSpace | undefined {
  const root = path[0], entry = path.length - 1;
  if (root?.type !== 'WORLD' || !root.map || entry > 9 || path.some((n, i) => i > 0 &&
    (n.parent_id !== path[i - 1].id || n.root_id !== root.id || !atlasGrid(n)
      || !withinMap(n.coordinates, path[i - 1].map!) || !single(n)))) return;
  // World → country → region → settlement → campsite → building → interior.
  const last = Math.max(entry, 6);
  const bounds = levelBounds(root, entry);
  // Clamp in Cartesian space. A rectangular pixel clamp would expose four empty
  // triangles beyond the world diamond. Keep the final subcell reachable.
  const inset = .5 / 5 ** (last - entry);
  function limit(view: View) {
    const p = atPivot(view);
    const dx = Math.min(bounds.x + bounds.width - .5 - inset, Math.max(bounds.x - .5 + inset, p.x)) - p.x;
    const dy = Math.min(bounds.y + bounds.height - .5 - inset, Math.max(bounds.y - .5 + inset, p.y)) - p.y;
    return { ...view, x: view.x + (dx + dy) * spacing, y: view.y + (dx - dy) * rowHeight };
  }
  return { root, entry, last, inset, minZoom: .72 / 5 ** entry, maxZoom: 2 * 5 ** (last - entry), limit };
}

// Both drawings occupy exactly the same physical rectangle at the crossover.
export function blend(space: AtlasSpace, zoom: number) {
  const depth = Math.max(0, Math.min(space.depthLimit ?? space.last, space.entry + Math.log(zoom) / Math.log(5)));
  const low = Math.floor(depth);
  const t = Math.max(0, Math.min(1, (depth - low - .30) / .40));
  const mix = t * t * (3 - 2 * t);
  // The drawings fade continuously. Only the interactive layer has hysteresis.
  const switchAt = space.campSide === 'city' ? .55 : space.campSide === 'camp' ? .45 : .5;
  const high = Math.min(space.last, low + 1);
  return { low, high, mix, active: depth - low < switchAt ? low : high };
}

export function tileAddress(p: MapPoint, depth: number): Address {
  return { depth, x: 5 * Math.floor(p.x / 5 + .5), y: 5 * Math.floor(p.y / 5 + .5) };
}
export const addressKey = (a: Address) => a.depth + ':' + a.x + ':' + a.y;
export function above(a: Address) {
  return a.depth === 1 ? { depth: 0, x: 0, y: 0 } : tileAddress({ x: a.x / 5, y: a.y / 5 }, a.depth - 1);
}

// Only enumerate blocks intersecting the camera plus a small look-ahead margin.
export function visibleBlocks(space: AtlasSpace, view: View, depth: number, pan?: MapPoint) {
  if (depth === 0) return [{ depth, x: 0, y: 0 }];
  const box = layerView(view, 5 ** (depth - space.entry));
  const centre = atPivot(box);
  const rx = box.width / (2 * spacing), ry = box.height / (2 * rowHeight);
  const radius = (rx + ry) / 2 + 3;
  const b = levelBounds(space.root, depth), list: Address[] = [];
  for (let x = 5 * Math.ceil((centre.x - radius) / 5); x <= centre.x + radius; x += 5) {
    for (let y = 5 * Math.ceil((centre.y - radius) / 5); y <= centre.y + radius; y += 5) {
      const dx = x - centre.x, dy = y - centre.y;
      if (Math.abs(dx + dy) > rx + 6 || Math.abs(dx - dy) > ry + 6 || !withinMap({ x, y }, b)) continue;
      // The projected 5 × 5 diamond extends five screen steps along each
      // axis. Keep the extra half-cell only ahead of a moving camera.
      if (pan && dx * pan.x + dy * pan.y < 0 && (Math.abs(dx + dy) > rx + 5 || Math.abs(dx - dy) > ry + 5
        || Math.max(Math.abs(dx), Math.abs(dy)) > radius - .5)) continue;
      list.push({ depth, x, y });
    }
  }
  const distance = (a: Address) => (a.x - centre.x) ** 2 + (a.y - centre.y) ** 2;
  return list.sort((a, b) => distance(a) - distance(b));
}

export function childAt(parent: AtlasTile, target: Address) {
  const x = target.x / 5 - parent.offset.x, y = target.y / 5 - parent.offset.y;
  const hits = parent.map.items.filter(n => n.status !== 'archived' && occupiesCell(n, { x, y }));
  if (hits.length !== 1) return;
  const child = hits[0];
  if (child.parent_id !== parent.node.id || child.root_id !== parent.node.root_id || !atlasGrid(child)
    || !single(child) || !accessible(child) || child.status !== 'active') return;
  if (parent.map.equipment_cells?.some(p => p.x === x && p.y === y)) return;
  return child;
}
