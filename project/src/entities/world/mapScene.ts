import { lockedBed } from './mapZoom';
import type { MapPoint } from '@/entities/world/coordinates';
import { worldToPixel } from '@/entities/world/coordinates';
import { nodeLabels, worldMapIcon, type MapBounds, type WorldMapData, type WorldNode } from '@/entities/world/types';
import { withinMap } from '@/entities/world/mapSelection';

export interface Area { width: number; height: number }
export type View = Area & MapPoint;
export function limitView(area: Area, view: View): View {
  const offset = (v: number, size: number, span: number) => size > span
    ? (span - size) / 2 : Math.max(0, Math.min(v, span - size));
  return { ...view, x: offset(view.x, view.width, area.width), y: offset(view.y, view.height, area.height) };
}

// Anchors are fractions of the viewport, independent of screen size and pixel density.
// The point under the cursor (or initial pinch centre) follows the moving anchor.
export function zoomView(area: Area, view: View, factor: number, from: MapPoint, to = from, limit?: (v: View) => View): View {
  const width = view.width / factor, height = view.height / factor;
  const moved = {
    x: view.x + from.x * view.width - to.x * width,
    y: view.y + from.y * view.height - to.y * height,
    width, height,
  };
  return limit ? limit(moved) : limitView(area, moved);
}

export interface MapLayer { bounds: View; scale: number }

// Keep a small border around the viewport. The layer is independent of the full
// world size, even if the nearest two buildings are millions of cells apart.
export function mapLayer(view: View, scale: number, moving: boolean, previous?: MapLayer): MapLayer {
  const { x, y, width, height } = view;
  const dx = width * .3, dy = height * .3;
  const bounds = { x: x - dx, y: y - dy, width: width + 2 * dx, height: height + 2 * dy };
  if (previous) {
    const b = previous.bounds;
    const fitsX = x >= b.x && x + width <= b.x + b.width;
    const fitsY = y >= b.y && y + height <= b.y + b.height;
    // Reuse the bitmap during a gesture, then render at the final resolution.
    if (fitsX && fitsY && (scale === previous.scale || moving && scale <= previous.scale * 1.75)
      && b.width <= width * 3 && b.height <= height * 3) return previous;
    // Crossing one edge need not evict cached rows or columns on the other axis.
    if (fitsX && b.width === bounds.width) bounds.x = b.x;
    if (fitsY && b.height === bounds.height) bounds.y = b.y;
  }
  return { scale, bounds };
}

const icons = {
  camp: 'tent', estate: 'house', bed: 'seedling', cabin: 'house', market: 'store', square: 'comments',
  mine: 'mountain', forge: 'industry', warehouse: 'cubes', garden: 'carrot',
  chest: 'box', kitchen: 'utensils', site: 'hammer', shelter: 'tent',
  town: 'city', dump: 'trash-can', greenhouse: 'seedling', casino: 'dice',
  forest: 'tree', stone: 'gem', water: 'bottle-water', meadow: 'leaf',
  clay: 'cube', sand: 'sun', fire: 'fire', trap: 'bullseye',
  workshop: 'toolbox', drill: 'cogs', room: 'door-open', planned: 'flag',
} as const;
type Landmark = keyof typeof icons;

export function sceneIcon(node: WorldNode, kind = landmark(node)) {
  return kind ? icons[kind] : worldMapIcon(node);
}
// Some older public sites only expose their fixed registry code, not a kind.
const registered = new Map<string, Landmark>([
  ['npc-bot-forest', 'forest'], ['npc-bot-stone', 'stone'], ['npc-bot-water', 'water'],
  ['npc-bot-clay', 'clay'], ['npc-bot-meadow', 'meadow'], ['npc-bot-sand', 'sand'],
  ['npc-bot-cookfire', 'fire'], ['npc-bot-trap-1', 'trap'], ['npc-bot-trap-2', 'trap'],
  ['npc-bot-workshop', 'workshop'], ['npc-bot-drilling', 'drill'], ['npc-bot-canteen', 'kitchen'],
]);
export function landmark(node: WorldNode): Landmark | null {
  if (node.status === 'destroyed') return null;
  if (node.status === 'planned') return 'planned';
  if (node.status === 'constructing') return 'site';
  return legacyKind(node);
}
export function objectKind(node: WorldNode): Landmark | null {
  const visual = node.details?.map_kind;
  if (typeof visual === 'string' && Object.hasOwn(icons, visual)) return visual as Landmark;
  return legacyKind(node);
}
function legacyKind(node: WorldNode): Landmark | null {
  const known = registered.get(node.code);
  if (known) return known;
  if (node.type === 'SETTLEMENT') return 'town';
  if (node.type === 'CHEST') return 'chest';
  if (node.type === 'BED') return 'garden';
  if (node.type === 'ROOM') return 'room';
  if (node.type === 'PLOT') {
    const kind = node.details.resource_kind ?? node.details.plot_kind;
    if (kind === 'campsite') return 'camp';
    if (kind === 'square' || kind === 'dump' || kind === 'garden') return kind;
    if (kind === 'forest-plot') return 'forest';
    if (kind === 'stone-plot') return 'stone';
    if (kind === 'water-source') return 'water';
    if (kind === 'meadow-plot') return 'meadow';
    if (kind === 'sand-plot') return 'sand';
    if (kind === 'clay-plot') return 'clay';
    return node.extensions?.includes('garden') ? 'garden' : null;
  }
  if (node.type !== 'BUILDING') return null;
  const kind = node.details.building_kind;
  if (node.extensions?.includes('kitchen') || kind === 'field-kitchen') return 'kitchen';
  if (node.extensions?.includes('casino') || kind === 'casino') return 'casino';
  if (node.extensions?.includes('market') || kind === 'market') return 'market';
  if (node.extensions?.includes('mine') || kind === 'mine') return 'mine';
  if (kind === 'small-greenhouse') return 'greenhouse';
  if (kind === 'cookfire' || kind === 'campfire-place') return 'fire';
  if (kind === 'workshop-building') return 'workshop';
  if (kind === 'storage-building') return 'warehouse';
  if (kind === 'trap') return 'trap';
  if (kind === 'house') return 'cabin';
  if (kind === 'shelter' || kind === 'warehouse' || kind === 'forge') return kind;
  return null;
}

// Half-steps of the diamond projection. Keep the world coordinates on the nodes.
export const spacing = 116, rowHeight = 70;
export type Marker = MapPoint & { nodes: WorldNode[] };
const conditions: Record<string, [string, string]> = {
  planned: ['flag', 'Запланирован'], constructing: ['hammer', 'Строится'], paused: ['pause', 'На паузе'],
  damaged: ['wrench', 'Повреждён'], destroyed: ['times-circle', 'Разрушен'],
};

export function markerDetails(node: WorldNode, parent: WorldNode, presence: Record<number, number> | undefined, here: boolean, overview = false) {
  // A live zero supersedes a positive count from the initial map.
  const count = presence?.[node.id] ?? node.presence_count;
  const home = parent.type === 'SETTLEMENT' && node.type === 'PLOT' && node.owned_by_me;
  const locked = !overview && lockedBed(node);
  const signs: [string, string][] = [];
  if (home) signs.push(['flag', 'Ваша стоянка']);
  if (node.details.is_lodging) signs.push(['bed', 'Ваш ночлег']);
  if (locked) signs.push(['lock', 'Закрыта']);
  if (conditions[node.status]) signs.push(conditions[node.status]);
  const info = [nodeLabels[node.type], node.coordinates.x + ', ' + node.coordinates.y];
  if (node.owned_by_me && !home) info.push('Ваш объект');
  if (here) info.push('Вы здесь');
  if (count) info.push('Персонажей в объекте и его ветке: ' + count);
  info.push(...signs.map(([, title]) => title));
  return { home, locked, count, signs, description: info.join(' · ') };
}

function project({ x, y }: MapPoint): MapPoint {
  return { x: x + y, y: y - x };
}
export function buildMapScene(items: WorldNode[], ground: WorldMapData['cells'] = [], bounds?: MapBounds, fixedOrigin?: { minX: number; maxY: number }) {
  // The world API has already projected the selected branch into map.items.
  // Leave two cells around the outermost buildings for moving the camera.
  const nodes = items.filter(node => node.status !== 'archived');
  const { x, y } = project(nodes[0]?.coordinates ?? ground[0] ?? bounds ?? { x: 0, y: 0 });
  let left = x, right = x, top = y, bottom = y;
  function include(p: MapPoint) {
    left = Math.min(left, p.x); right = Math.max(right, p.x);
    top = Math.max(top, p.y); bottom = Math.min(bottom, p.y);
  }
  // Four corners suffice even when most of the world has never been explored.
  if (bounds) {
    for (const x of [bounds.x, bounds.x + bounds.width - 1]) {
      for (const y of [bounds.y, bounds.y + bounds.height - 1]) include(project({ x, y }));
    }
  }
  const states = new Map<string, 'open' | 'discovered'>();
  for (const cell of ground) {
    include(project(cell));
    states.set(`${cell.x},${cell.y}`, cell.state);
  }
  for (const node of nodes) include(project(node.coordinates));
  const span = (range: number, min: number) => Math.max(min, range + 5);
  const columns = span(right - left, 9), rows = span(top - bottom, 9);
  const area = { width: columns * spacing, height: rows * rowHeight };
  const origin = fixedOrigin ?? { minX: left - Math.floor((columns - (right - left)) / 2), maxY: top + Math.floor((rows - (top - bottom)) / 2) };
  const markers = new Map<string, Marker>();
  const entries = nodes.map(node => {
    const { x, y } = worldToPixel(project(node.coordinates), origin, 1);
    const key = `${x},${y}`;
    const marker: Marker = markers.get(key) ?? { x: (x + .5) * spacing, y: (y + .5) * rowHeight, nodes: [] };
    markers.set(key, marker);
    marker.nodes.push(node);
    return { node, marker };
  });
  const first = entries.find(e => e.node.is_here) ?? entries.find(e => e.node.owned_by_me) ?? entries[0];
  return { area, entries, markers, first, grid: { origin, states, bounds, continuous: !!fixedOrigin, regions: undefined as MapBounds[] | undefined } };
}

export type PlotGrid = ReturnType<typeof buildMapScene>['grid'];
export type PlotState = 'open' | 'discovered' | 'closed';

export function plotState(grid: PlotGrid, point: MapPoint): PlotState | undefined {
  if (grid.regions && !grid.regions.some(b => withinMap(point, b))) return;
  const known = grid.states.get(`${point.x},${point.y}`);
  return known ?? (grid.bounds && withinMap(point, grid.bounds) ? 'closed' : undefined);
}

export function plotCenter(grid: PlotGrid, point: MapPoint): MapPoint {
  const { x, y } = worldToPixel(project(point), grid.origin, 1);
  return { x: (x + .5) * spacing, y: (y + .5) * rowHeight };
}

// Invert the projection, rounding on the two world axes to hit the exact diamond.
export function plotAt(grid: PlotGrid, pixel: MapPoint, clamp = false): MapPoint | undefined {
  const sum = pixel.x / spacing - .5 + grid.origin.minX;
  const difference = grid.origin.maxY + .5 - pixel.y / rowHeight;
  const point = { x: Math.floor((sum - difference + 1) / 2), y: Math.floor((sum + difference + 1) / 2) };
  const b = grid.bounds;
  if (clamp && b) return {
    x: Math.max(b.x, Math.min(point.x, b.x + b.width - 1)),
    y: Math.max(b.y, Math.min(point.y, b.y + b.height - 1)),
  };
  if (plotState(grid, point)) return point;
}

export function plotOutline(start: MapPoint, end: MapPoint) {
  const left = Math.min(start.x, end.x), right = Math.max(start.x, end.x) + 1;
  const bottom = Math.min(start.y, end.y), top = Math.max(start.y, end.y) + 1;
  return [{ x: left, y: bottom }, { x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }];
}

// Adjacent centres are separated by (±spacing, ±rowHeight). Their diamonds
// share the exact same vertices, with no padding or independent rounding.
export const diamond = `m0 -${rowHeight}l${spacing} ${rowHeight} -${spacing} ${rowHeight} -${spacing} -${rowHeight}Z`;

export function plotPaths(grid: PlotGrid, view: View, offset: MapPoint) {
  const paths = { unknown: '', blocks: '', open: '', discovered: '', closed: '', edges: '', cells: [] as { cell: MapPoint; x: number; y: number; state: PlotState }[] };
  const bounds = grid.bounds;
  // Only enumerate the cached viewport, not the full rectangular world.
  for (let row = Math.floor(view.y / rowHeight - .5); row < (view.y + view.height) / rowHeight + .5; row++) {
    const difference = grid.origin.maxY - row;
    for (let col = Math.floor(view.x / spacing - .5); col < (view.x + view.width) / spacing + .5; col++) {
      const sum = grid.origin.minX + col;
      if ((sum - difference) % 2 !== 0) continue;
      const cell = { x: (sum - difference) / 2, y: (sum + difference) / 2 };
      const state = plotState(grid, cell);
      const x = (col + .5) * spacing - offset.x, y = (row + .5) * rowHeight - offset.y;
      if (!state) {
        if (grid.continuous && bounds && withinMap(cell, bounds)) {
          paths.unknown += `M${x} ${y}${diamond}`;
          if ((cell.x + 2) % 5 === 0) paths.blocks += `M${x - spacing} ${y}l${spacing} -${rowHeight}`;
          if ((cell.y - 2) % 5 === 0) paths.blocks += `M${x} ${y - rowHeight}l${spacing} ${rowHeight}`;
        }
        continue;
      }
      paths[state] += `M${x} ${y}${diamond}`;
      paths.cells.push({ cell, x, y, state });
      // Draw a shared dashed edge once. Overlapping reversed dashes turn solid
      // at some zoom levels. Only the outer rim needs the two bottom edges.
      if (state === 'closed' && bounds) {
        paths.edges += `M${x - spacing} ${y}l${spacing} -${rowHeight} ${spacing} ${rowHeight}`;
        if (grid.regions ? !plotState(grid, { x: cell.x + 1, y: cell.y }) : cell.x === bounds.x + bounds.width - 1) paths.edges += `l-${spacing} ${rowHeight}`;
        if (grid.regions ? !plotState(grid, { x: cell.x, y: cell.y - 1 }) : cell.y === bounds.y) paths.edges += `M${x} ${y + rowHeight}l-${spacing} -${rowHeight}`;
      }
    }
  }
  return paths;
}

export function visibleMarkers(markers: Map<string, Marker>, view: View) {
  const visible: Marker[] = [];
  // The target area and caption span two half-rows.
  for (let y = Math.floor(view.y / rowHeight - .5); y < (view.y + view.height) / rowHeight + .5; y++) {
    for (let x = Math.floor(view.x / spacing); x < (view.x + view.width) / spacing; x++) {
      const marker = markers.get(`${x},${y}`);
      if (marker) visible.push(marker);
    }
  }
  return visible;
}
