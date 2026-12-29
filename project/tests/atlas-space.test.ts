import { describe, expect, it, vi } from 'vitest';
import { useAtlasSpace } from '../src/components/pages/world/useAtlasSpace';
import { above, address, atlasOrigin, atlasSpace, atPivot, blend, childAt, inLayer, layerView, levelBounds, placeTile, tileAddress, visibleBlocks } from '../src/entities/world/atlasSpace';
import { atlasBounds, atlasTile, drawAtlas, localPoint, neighbours, scenePoint, shareSide, sharedEdge, tileAt } from '../src/entities/world/campAtlas';
import { occupiesCell } from '../src/entities/world/coordinates';
import { conflicts } from '../src/entities/world/mapZoom';
import { buildMapScene, plotAt, plotCenter, plotPaths, rowHeight, spacing, zoomView } from '../src/entities/world/mapScene';
import type { WorldNode, WorldScreen } from '../src/entities/world/types';

const map = { x: -2, y: -2, width: 5, height: 5 };
function node(id: number, type: WorldNode['type'], parent_id: number | null, x = 0, y = 0) {
  return { id, type, parent_id, root_id: 1, coordinates: { x, y }, map, status: 'active', details: {} } as WorldNode;
}
const root = node(1, 'WORLD', null);
const country = node(2, 'COUNTRY', 1, -1, 1);
const region = node(3, 'REGION', 2);
const city = node(4, 'SETTLEMENT', 3);
const next = node(5, 'SETTLEMENT', 3, 1);
const west = node(6, 'PLOT', 4, 2);
const east = node(7, 'PLOT', 5, -2);
const branch = [root, country, region];
const home = [...branch, city, west], other = [...branch, next, east];
const space = atlasSpace(home)!;
const bounds = levelBounds(root, space.entry);
const grid = buildMapScene([], [], bounds, atlasOrigin).grid;

function tile(path: WorldNode[], items: WorldNode[] = []) {
  const node = path.at(-1)!;
  return atlasTile({ navigation: { node, breadcrumbs: path }, map: { node_id: node.id, bounds: node.map, items, cells: [] } } as WorldScreen)!;
}
function viewAt({ x, y }: { x: number; y: number }) {
  const center = plotCenter(grid, { x, y });
  return { x: center.x - 600, y: center.y - 400, width: 1200, height: 800 };
}

describe('atlas coordinates with and without a country', () => {
  const area = node(12, 'REGION', root.id, -1, 1);
  const town = node(13, 'SETTLEMENT', area.id, 1, -2);
  const camp = node(14, 'PLOT', town.id, -2, 1);
  const house = node(15, 'BUILDING', camp.id, 1, 2);
  const room = node(16, 'ROOM', house.id, 0, -1);
  const branch = [area, town, camp, house, room];

  it.each([[0, 0], [-1, 1], [2, -2]])('keeps the local grid when a country is inserted at (%i, %i)', (x, y) => {
    const parent = node(17, 'COUNTRY', root.id, x, y);
    for (let i = 0; i < branch.length; ++i) {
      const before = [root, ...branch.slice(0, i + 1)];
      const after = [root, parent, { ...area, parent_id: parent.id }, ...branch.slice(1, i + 1)];
      const old = placeTile(tile(before)), current = placeTile(tile(after));
      expect(current.node.id).toBe(old.node.id);
      expect(atlasSpace(after)?.entry).toBe(atlasSpace(before)!.entry + 1);
      expect(above(address(after))).toEqual(address(after.slice(0, -1)));
      // These are grid cells on the screen. Metres come from the server.
      const stride = [25, 125, 625, 3125, 15625][i];
      const layer = buildMapScene([], [], levelBounds(root, after.length - 1), atlasOrigin).grid;
      for (const local of [{ x: -2, y: 2 }, { x: 0, y: 0 }, { x: 2, y: -2 }]) {
        const a = scenePoint(old, local), b = scenePoint(current, local);
        expect(b).toEqual({ x: a.x + x * stride, y: a.y + y * stride });
        expect(localPoint(current, plotAt(layer, plotCenter(layer, b))!)).toEqual(local);
      }
    }
  });

  it('keeps a shifted rectangular room local on either path', () => {
    const interior = { ...room, map: { x: 7, y: -9, width: 2, height: 3 } };
    for (const path of [[root, area], [root, country, { ...area, parent_id: country.id }]]) {
      const trail = [...path, town, camp, house, interior];
      expect(atlasSpace(trail)).toBeUndefined();
      expect(atlasBounds(tile(trail))).toEqual(interior.map);
    }
  });
});

describe('neighbouring camps in world coordinates', () => {
  const path = [...branch, city];
  const camp = (id: number, x: number, y: number) => ({
    ...node(id, 'PLOT', city.id, x, y), details: { plot_kind: 'campsite' },
  });
  const a = camp(20, 0, 0);
  const first = placeTile(tile([...path, a]));

  it.each([[1, 0], [-1, 0], [0, 1], [0, -1]])('joins all five plots towards (%i, %i) without moving the originals', (dx, dy) => {
    const b = camp(21, dx, dy);
    const shed = node(22, 'BUILDING', b.id, -2 * dx, -2 * dy);
    const source = tile([...path, b], [shed]);
    source.map.equipment_cells = [{ x: 1, y: 1, item_id: 7 }];
    const before = structuredClone(source);
    const second = placeTile(source);
    const pair = [first, second];
    const drawing = drawAtlas(pair, bounds);
    const layer = { ...grid, regions: pair.map(t => t.bounds) };
    const center = plotCenter(layer, { x: first.offset.x + 2.5 * dx, y: first.offset.y + 2.5 * dy });
    const view = { x: center.x - 8 * spacing, y: center.y - 8 * rowHeight, width: 16 * spacing, height: 16 * rowHeight };
    const cells = plotPaths(layer, view, { x: 0, y: 0 }).cells;
    expect(cells).toHaveLength(50);
    expect(new Set(cells.map(p => p.cell.x + ',' + p.cell.y)).size).toBe(50);
    expect(new Set(cells.map(p => p.cell.x)).size).toBe(dx ? 10 : 5);
    expect(new Set(cells.map(p => p.cell.y)).size).toBe(dy ? 10 : 5);
    for (const { cell } of cells) {
      const owner = tileAt(pair, cell)!;
      expect(tileAt([second, first], cell)).toBe(owner);
      expect(tileAddress(cell, space.entry)).toEqual(address(owner.page.navigation!.breadcrumbs));
      expect(scenePoint(owner, localPoint(owner, cell))).toEqual(cell);
      expect(plotAt(layer, plotCenter(layer, cell))).toEqual(cell);
    }

    expect(shareSide(a, b)).toBe(true);
    const edge = sharedEdge(first, second)!;
    expect(sharedEdge(second, first)).toEqual(edge);
    expect(edge).toEqual([
      { x: first.offset.x + (dx > 0 ? 3 : -2), y: first.offset.y + (dy > 0 ? 3 : -2) },
      { x: first.offset.x + (dx < 0 ? -2 : 3), y: first.offset.y + (dy < 0 ? -2 : 3) },
    ]);
    const across = (normal: number, along: number) => dx ? { x: normal * dx, y: along } : { x: along, y: normal * dy };
    for (let i = -2; i <= 2; ++i) {
      const p = scenePoint(first, across(2, i)), q = scenePoint(second, across(-2, i));
      expect(q).toEqual({ x: p.x + dx, y: p.y + dy });
      // An exact hit on the shared edge belongs to the positive side.
      const middle = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      expect(plotAt(layer, plotCenter(layer, middle))).toEqual(dx + dy > 0 ? q : p);
    }
    expect(drawing.items[0].coordinates).toEqual(scenePoint(first, across(3, 0)));
    expect(localPoint(second, drawing.equipment_cells![0])).toEqual({ x: 1, y: 1 });
    expect(source).toEqual(before);
  });

  it.each([[1, 1], [-1, 1], [1, -1], [-1, -1]])('does not turn a shared corner (%i, %i) into a side', (x, y) => {
    const diagonal = camp(23, x, y);
    const other = placeTile(tile([...path, diagonal]));
    expect(shareSide(a, diagonal)).toBe(false);
    expect(sharedEdge(first, other)).toBeUndefined();
    expect(sharedEdge(other, first)).toBeUndefined();
  });
});

describe('local maps outside the continuous 5 × 5 grid', () => {
  const camp = { ...west, details: { plot_kind: 'campsite' } };
  const path = [...branch, city, camp];
  const building = node(30, 'BUILDING', camp.id);
  const room = node(31, 'ROOM', building.id);

  it.each([
    { x: -2, y: -1, width: 5, height: 2 },
    { x: 7, y: -9, width: 5, height: 5 },
    { x: -4, y: 3, width: 1, height: 7 },
    { x: 3, y: -4, width: 9, height: 1 },
    { x: -1, y: -1, width: 2, height: 3, interior: true },
  ])('round-trips $width × $height at ($x, $y) without synthesizing adjacent land', ({ interior, ...b }) => {
    const route = interior ? [...path, building, { ...room, map: b }] : [...path, { ...building, map: b }];
    const last = { x: b.x + b.width - 1, y: b.y + b.height - 1 };
    const marker = node(32, 'CHEST', route.at(-1)!.id, last.x, last.y);
    const local = tile(route, [marker]);
    expect(atlasSpace(route)).toBeUndefined();
    expect(atlasBounds(local)).toEqual(b);
    const scene = buildMapScene(local.map.items, [], atlasBounds(local));
    const view = { ...scene.area, x: 0, y: 0 };
    const cells = plotPaths(scene.grid, view, view).cells;
    expect(cells).toHaveLength(b.width * b.height);
    for (let x = b.x; x <= last.x; x++) for (let y = b.y; y <= last.y; y++) {
      const p = { x, y };
      const center = plotCenter(scene.grid, p);
      expect(plotAt(scene.grid, center)).toEqual(p);
      expect(cells).toContainEqual({ cell: p, ...center, state: 'closed' });
    }
    for (const p of [{ x: b.x - 1, y: b.y }, { x: b.x, y: b.y - 1 },
      { ...last, x: last.x + 1 }, { ...last, y: last.y + 1 }]) {
      expect(plotAt(scene.grid, plotCenter(scene.grid, p))).toBeUndefined();
    }
    const pixel = plotCenter(scene.grid, last);
    expect(scene.first?.marker).toMatchObject(pixel);
    const pivot = { x: pixel.x / view.width, y: pixel.y / view.height };
    const zoomed = zoomView(scene.area, view, 1.75, pivot);
    expect(zoomed.x + zoomed.width * pivot.x).toBeCloseTo(pixel.x);
    expect(zoomed.y + zoomed.height * pivot.y).toBeCloseTo(pixel.y);
    const restored = zoomView(scene.area, zoomed, 1 / 1.75, pivot);
    expect(restored.x).toBeCloseTo(view.x);
    expect(restored.y).toBeCloseTo(view.y);
    expect(marker.coordinates).toEqual(last);
  });

  it('still reserves the surrounding terrain for a saved single-cell outline', () => {
    const one = { ...building, footprint: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }] };
    expect(atlasBounds(tile([...path, one]))).toEqual({ x: -12, y: -12, width: 25, height: 25 });
  });

  it.each([
    { outline: [[0, 0], [2, 0], [2, 2], [0, 2]], count: 4 },
    { outline: [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]], count: 3 },
  ])('keeps a 5 × 5 interior local when its parent footprint covers $count cells', ({ outline, count }) => {
    const multi = { ...building, footprint: outline.map(([x, y]) => ({ x, y })) };
    const adjacent = node(33, 'BUILDING', camp.id, -1, 0);
    const source = tile(path, [multi, adjacent]);
    const before = structuredClone(source.map);
    const placed = placeTile(source);
    const drawn = drawAtlas([placed], bounds).items[0];
    const occupied = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }].slice(0, count);
    expect(conflicts(source.map)).toEqual([]);
    for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
      const p = scenePoint(placed, { x, y });
      expect(occupiesCell(drawn, p)).toBe(occupied.some(c => c.x === x && c.y === y));
      expect(localPoint(placed, p)).toEqual({ x, y });
    }
    for (const point of occupied) {
      const p = scenePoint(placed, point);
      expect(childAt(placed, { depth: path.length, x: p.x * 5, y: p.y * 5 })).toBeUndefined();
    }
    const interior = tile([...path, multi], [room]);
    expect(neighbours(interior, source.page)).toEqual({ neighbours: [], incompatible: true });
    expect(atlasSpace([...path, multi, room])).toBeUndefined();
    expect(atlasBounds(interior)).toEqual(map);
    expect(source.map).toEqual(before);
  });
});

describe('continuous camera', () => {
  it('carries signed coordinates across the last cell of one city to the first in the next', () => {
    const a = address(home), b = address(other);
    expect(b.x - a.x).toBe(5);
    expect(above(b)).toEqual(address([...branch, next]));
    expect(above(above(b))).toEqual(address(branch));
    expect(sharedEdge(placeTile(tile(home)), placeTile(tile(other)))).toHaveLength(2);
    expect(tileAddress({ x: a.x + 2.49, y: a.y }, 4)).toEqual(a);
    expect(tileAddress({ x: a.x + 2.5, y: a.y }, 4)).toEqual(b);
  });
  it('looks ahead only in the pan direction and keeps every intersecting block behind', () => {
    const view = { x: -4 * spacing, y: -4 * rowHeight, width: 9 * spacing, height: 9 * rowHeight };
    const blocks = (x: number) => visibleBlocks(space, view, 4, { x, y: 0 }).map(a => [a.x, a.y]);
    for (const direction of [-1, 1]) {
      const ahead = blocks(direction);
      expect(ahead).toContainEqual([5 * direction, 5]);
      expect(ahead).not.toContainEqual([-5 * direction, 5]);
      expect(ahead).toContainEqual([-5 * direction, 0]);
      expect(ahead).toContainEqual([0, 0]);
    }
  });
  it('clips all layers at the world rim without allocating a global grid', () => {
    expect(bounds).toEqual({ x: -1562, y: -1562, width: 3125, height: 3125 });
    const rim = space.limit(viewAt({ x: 100000, y: -100000 }));
    const point = atPivot(layerView(rim, 25));
    expect(point.x).toBeCloseTo(39062);
    expect(point.y).toBeCloseTo(-39062);
    const blocks = visibleBlocks(space, rim, 4);
    expect(blocks.length).toBeLessThan(12);
    expect(blocks.every(b => b.x <= 1560 && b.y >= -1560)).toBe(true);
    expect(blend(space, space.minZoom).active).toBe(0);
    expect(blend(space, space.maxZoom).active).toBe(6);
  });
  it('keeps the cursor or moving pinch midpoint stationary in world space at any scale', () => {
    const start = viewAt(address(home)), from = { x: .77, y: .18 }, to = { x: .37, y: .55 };
    for (const z of [.05, .2, 1, Math.sqrt(5), 5, 25]) {
      const moved = zoomView(start, start, z, from, to, space.limit);
      const depth = blend(space, z).active;
      const factor = 5 ** (depth - space.entry);
      const p = atPivot(layerView(moved, factor), to);
      expect(p.x / factor).toBeCloseTo(atPivot(start, from).x);
      expect(p.y / factor).toBeCloseTo(atPivot(start, from).y);
      expect(zoomView(start, moved, 1 / z, to, from, space.limit).x).toBeCloseTo(start.x);
    }
    expect(blend(space, Math.sqrt(5)).mix).toBeCloseTo(.5);
    const child = plotCenter(grid, address(home));
    expect(inLayer(child, .2)).toEqual(plotCenter(grid, { x: address(home).x / 5, y: address(home).y / 5 }));
  });
  it('draws unvisited blocks before the neighbour arrives and never makes them selectable', () => {
    const a = placeTile(tile(home)), b = placeTile(tile(other));
    const local = { ...grid, regions: [a.bounds] };
    const position = plotCenter(local, b.offset);
    const paths = plotPaths(local, viewAt(b.offset), { x: 0, y: 0 });
    expect(paths.unknown).not.toBe('');
    expect(paths.blocks).not.toBe('');
    expect(plotAt(local, position)).toBeUndefined();
    local.regions.push(b.bounds);
    expect(plotAt(local, position)).toEqual(b.offset);
    expect(plotCenter(local, b.offset)).toEqual(position);
  });
  it('never guesses the contents of locked, ambiguous or nonstandard cells', () => {
    const one = { ...east, footprint: [{ x: -2, y: 0 }, { x: -1, y: 0 }, { x: -2, y: 1 }] };
    const read = (...nodes: WorldNode[]) => childAt(placeTile(tile([...branch, next], nodes)), address(other));
    expect(read(one)).toBe(one);
    expect(read(east, { ...east, id: 33 })).toBeUndefined();
    expect(read(east, { ...east, coordinates: { x: -2, y: -1 }, footprint: [
      { x: -2, y: -1 }, { x: -1, y: -1 }, { x: -1, y: 1 }, { x: -2, y: 1 },
    ] })).toBeUndefined();
    expect(read({ ...east, type: 'BED' })).toBeUndefined();
    expect(read({ ...east, root_id: 7 })).toBeUndefined();
    expect(atlasSpace([...branch, { ...city, map: { ...map, width: 8 } }])).toBeUndefined();
  });
});

describe('zoom from a mixed world to a campsite', () => {
  const area = node(12, 'REGION', root.id, 1, -1);
  const town = node(13, 'SETTLEMENT', area.id, -1, 1);
  const legacy = [root, area, town, node(14, 'PLOT', town.id, 1)];
  const children = [country, area];

  const shifted = [root, { ...country, map: { ...map, x: -4, y: 0 } },
    { ...region, coordinates: { x: -4, y: 4 } }, city, west];
  it.each([home, legacy, shifted].map(path => ({ path, first: path[1].type + '/' + path[1].map!.x })))('waits for each map via $first and reuses it on return', ({ path }) => {
    const pending = new Map<number, (page?: WorldScreen) => void>();
    const focus = vi.fn();
    const read = vi.fn((id: number, done: (page?: WorldScreen) => void) => pending.set(id, done));
    const camera = useAtlasSpace(read, focus);
    camera.start(tile([root], path === shifted ? [shifted[1], area] : children));
    const end = address(path);
    const view = viewAt({ x: end.x / 5 ** end.depth, y: end.y / 5 ** end.depth });
    const pivot = { x: .5, y: .5 };
    const zoomTo = (zoom: number) => {
      camera.viewport({ view: zoomView(view, view, zoom, pivot, pivot, camera.space.value!.limit), zoom, track: true, pivot });
    };
    const check = (depth: number) => {
      expect(camera.depth.value).toBe(depth);
      expect(focus.mock.lastCall?.[0]?.node.id).toBe(path[depth].id);
    };
    for (let i = 1; i < path.length; i++) {
      const scale = 5 ** i;
      zoomTo(scale);
      check(i - 1);
      expect(blend(camera.space.value!, scale).mix).toBe(0);
      // A small reversal while the request is pending still points at the same child.
      zoomTo(scale * .9);
      check(i - 1);
      pending.get(path[i].id)!(tile(path.slice(0, i + 1), path.slice(i + 1, i + 2)).page);
      check(i);
    }
    for (let i = end.depth - 1; i >= 0; i--) { zoomTo(5 ** i); check(i); }
    for (let i = 1; i <= end.depth; i++) { zoomTo(5 ** i); check(i); }
    const calls = read.mock.calls.map(([id]) => id);
    expect(calls.filter(id => path.some(n => n.id === id))).toEqual(path.slice(1).map(n => n.id));
    expect(new Set(calls).size).toBe(calls.length);
  });

  it.each([0, 1, 2])('does not enter or request an empty or locked area at depth %i', depth => {
    const path = home.slice(0, depth + 1);
    const locked = { ...home[depth + 1], actions: [{ code: 'open', allowed: false, reasons: [] }] };
    const read = vi.fn(), focus = vi.fn();
    const camera = useAtlasSpace(read, focus);
    camera.start(tile(path, [locked]));
    const offset = address(path);
    for (const point of [locked.coordinates, { x: 2, y: -2 }]) {
      const view = viewAt({ x: offset.x + point.x, y: offset.y + point.y });
      const pivot = { x: .5, y: .5 };
      for (const zoom of [2, 5, 3, 1]) {
        camera.viewport({ view: zoomView(view, view, zoom, pivot, pivot, camera.space.value!.limit), zoom, track: true, pivot });
        expect(camera.depth.value).toBe(depth);
        expect(blend(camera.space.value!, zoom).mix).toBe(0);
        expect(focus.mock.lastCall?.[0]?.node.id).toBe(path[depth].id);
      }
    }
    expect(read.mock.calls.map(([id]) => id)).not.toContain(locked.id);
  });
});

describe('zooming from the city into a campsite', () => {
  const path = [...branch, city];
  const camp = { ...west, details: { plot_kind: 'campsite' } };
  const denied = { ...camp, actions: [{ code: 'open', allowed: false, reasons: [] }] };
  function start(items: WorldNode[]) {
    const pending = new Map<number, (page?: WorldScreen) => void>();
    const focus = vi.fn();
    const read = vi.fn((id: number, done: (page?: WorldScreen) => void) => pending.set(id, done));
    const camera = useAtlasSpace(read, focus);
    camera.start(tile(path, items));
    const centre = address(path);
    const zoom = (x: number, scale: number, pan = false) => {
      const view = viewAt({ x: centre.x + x, y: centre.y });
      const pivot = { x: .5, y: .5 };
      camera.viewport({ view: zoomView(view, view, scale, pivot, pivot, camera.space.value!.limit), zoom: scale,
        track: true, pivot: pan ? undefined : pivot });
      expect(blend(camera.space.value!, scale).active).toBe(camera.depth.value);
    };
    return { camera, zoom, pending, focus, read };
  }
  it('warms only the camp under the pivot and switches once each way through small reversals', () => {
    const neighbour = { ...camp, id: 22, coordinates: { x: 1, y: 0 } };
    const { camera, zoom, pending, read } = start([camp, neighbour]);
    zoom(2, 1.82);
    expect(pending.has(camp.id)).toBe(true);
    for (const z of [2.52, 2.2]) {
      zoom(2, z);
      expect(camera.depth.value).toBe(3);
      expect(blend(camera.space.value!, z).mix).toBe(0);
    }
    pending.get(camp.id)!(tile([...path, camp]).page);
    expect(blend(camera.space.value!, 2.2).mix).toBeGreaterThan(0);
    for (const [expected, scales] of [
      [3, [2.27, 2.20, 2.38, 2.42]], [4, [2.43, 2.39, 3.45, 2.47, 2.22, 2.07]], [3, [2.06, 2.09, 2.20, 1]],
    ] as const) {
      for (const z of scales) {
        zoom(2, z);
        expect(camera.depth.value).toBe(expected);
        expect(blend(camera.space.value!, z).mix).toBeCloseTo(blend(atlasSpace(path)!, z).mix, 8);
      }
    }
    expect(read.mock.calls.filter(([id]) => id === camp.id || id === neighbour.id).map(([id]) => id)).toEqual([camp.id]);
  });
  it('uses the same crossover on a direct camp visit without changing other zoom levels', () => {
    const camera = useAtlasSpace((id, done) => { if (id === city.id) done(tile(path, [camp]).page); }, vi.fn());
    camera.start(tile([...path, camp]));
    const view = viewAt(address(home)), pivot = { x: .5, y: .5 };
    for (const [zoom, expected] of [[.55, 4], [.44, 4], [.41, 3], [.45, 3], [.49, 4]]) {
      camera.viewport({ view: zoomView(view, view, zoom, pivot, pivot, space.limit), zoom, track: true, pivot });
      expect(camera.depth.value).toBe(expected);
    }
  });
  it('leaves the ordinary zoom threshold intact for other city objects', () => {
    const { camera, zoom, pending } = start([west]);
    zoom(2, 2);
    pending.get(west.id)!(tile(home).page);
    zoom(2, 2.27);
    expect(camera.depth.value).toBe(4);
    zoom(2, 2.2);
    expect(camera.depth.value).toBe(3);
  });
  it.each(['empty', 'denied'])('scales the city without fading or requesting a child over %s land', kind => {
    const { camera, pending, focus, zoom } = start(kind === 'empty' ? [] : [denied]);
    for (const scale of [2, 2.5, 5, 3, 1]) {
      zoom(2, scale);
      expect(camera.depth.value).toBe(3);
      expect(blend(camera.space.value!, scale).mix).toBe(0);
      expect(focus.mock.lastCall?.[0].node.id).toBe(city.id);
      expect(pending.has(camp.id)).toBe(false);
      if (scale === 5) {
        zoom(2, scale, true);
        expect(camera.depth.value).toBe(3);
      }
    }
  });
  it('uses the latest pivot when a child arrives and zooms out to the same parent', () => {
    const { camera, pending, focus, zoom } = start([camp]);
    zoom(2, 2);
    expect(pending.has(camp.id)).toBe(true);
    zoom(1, 3);
    pending.get(camp.id)!(tile([...path, camp]).page);
    expect(camera.depth.value).toBe(3);
    expect(focus.mock.lastCall?.[0].node.id).toBe(city.id);
    zoom(2, 5);
    expect(camera.depth.value).toBe(4);
    expect(focus.mock.lastCall?.[0].node.id).toBe(camp.id);
    zoom(2, 1);
    expect(camera.depth.value).toBe(3);
    expect(focus.mock.lastCall?.[0].node.id).toBe(city.id);
  });
  it('reads the camp again on return after discovering the last cell in a real building', () => {
    const building = node(10, 'BUILDING', camp.id);
    const route = [...path, camp, building];
    const { camera, pending, zoom, focus, read } = start([camp]);
    zoom(2, 5);
    pending.get(camp.id)!(tile([...path, camp], [building]).page);
    zoom(2, 25);
    pending.get(building.id)!(tile(route).page);
    const child = camera.loaded.value.find(t => t.node.id === building.id)!;
    camera.replace(child, { ...child }, new Set([building.id, camp.id]));
    expect(camera.cached(camp.id)).toBeUndefined();
    zoom(2, 5);
    expect(read.mock.calls.filter(([id]) => id === camp.id)).toHaveLength(2);
    const fresh = tile([...path, { ...camp, revision: 77 }], [building]);
    pending.get(camp.id)!(fresh.page);
    expect(focus.mock.lastCall?.[0]?.node.revision).toBe(77);
    expect(camera.cached(building.id)).toBe(child.page);
  });
  it('keeps the exterior if the server denies the requested map', () => {
    const { camera, pending, focus, zoom } = start([camp]);
    zoom(2, 5);
    pending.get(camp.id)!(tile([...path, denied]).page);
    expect(camera.cached(camp.id)).toBeUndefined();
    expect(camera.depth.value).toBe(3);
    expect(focus.mock.lastCall?.[0].node.id).toBe(city.id);
  });
  it.each(['open', 'locked', 'empty', 'unavailable'])('keeps the building in view until a room is ready (%s)', kind => {
    const building = node(10, 'BUILDING', camp.id);
    const room = node(11, 'ROOM', building.id);
    if (kind === 'locked') room.actions = [{ code: 'open', allowed: false, reasons: [] }];
    const route = [...path, camp, building, room];
    const { camera, pending, zoom, focus, read } = start([camp]);
    function check(depth: number) {
      expect(camera.depth.value).toBe(depth);
      expect(focus.mock.lastCall?.[0]?.node.id).toBe(route[depth].id);
    }
    zoom(2, 5);
    check(3);
    pending.get(camp.id)!(tile(route.slice(0, 5), [building]).page);
    check(4);
    zoom(2, 25);
    check(4);
    pending.get(building.id)!(tile(route.slice(0, 6), kind === 'empty' ? [] : [room]).page);
    check(5);
    for (const scale of [50, 75, 125]) {
      zoom(2, scale);
      check(5);
    }
    const requested = kind === 'open' || kind === 'unavailable';
    if (requested) pending.get(room.id)!(kind === 'open' ? tile(route).page : undefined);
    check(kind === 'open' ? 6 : 5);
    for (const [scale, depth] of [[25, 5], [5, 4], [1, 3], [5, 4], [25, 5], [125, kind === 'open' ? 6 : 5]]) {
      zoom(2, scale);
      check(depth);
    }
    expect(read.mock.calls.filter(([id]) => id === room.id)).toHaveLength(requested ? 1 : 0);
  });
});

describe('navigation from real parent maps', () => {
  function load() {
    const pending = new Map<number, (page?: WorldScreen) => void>();
    const focus = vi.fn();
    const camera = useAtlasSpace((id, done) => {
      pending.set(id, done);
      expect(pending.size).toBeLessThanOrEqual(2);
    }, focus);
    function reply(id: number, page?: WorldScreen) {
      const callback = pending.get(id)!;
      pending.delete(id);
      callback(page);
    }
    camera.start(tile(home));
    camera.viewport({ view: viewAt(address(other)), zoom: 1, track: true });
    reply(city.id, tile([...branch, city], [west]).page);
    reply(region.id, tile(branch, [city, next]).page);
    return { pending, focus, camera, reply };
  }
  it('only fills a freed request slot from the latest window after a rapid reversal', () => {
    const path = [...branch, city];
    const camps = [-2, -1, 0, 1, 2].map(x => node(30 + x, 'PLOT', city.id, x));
    const pending = new Map<number, (page?: WorldScreen) => void>();
    const ids: number[] = [];
    const camera = useAtlasSpace((id, done) => {
      expect(pending.has(id)).toBe(false);
      pending.set(id, done);
      expect(pending.size).toBeLessThanOrEqual(2);
      ids.push(id);
    }, vi.fn());
    const pan = (x: number) => {
      const origin = address([...path, camps[x + 2]]);
      const view = { x: (origin.x + origin.y) * spacing, y: (origin.x - origin.y) * rowHeight,
        width: spacing, height: rowHeight };
      camera.viewport({ view, zoom: 1, track: true });
    };
    const reply = (id: number, page: WorldScreen) => {
      const done = pending.get(id)!;
      pending.delete(id);
      done(page);
    };
    camera.start(tile([...path, camps[2]]));
    pan(1);
    reply(city.id, tile(path, camps).page);
    for (const x of [1, 2, 1, -1, -2]) pan(x);
    expect(ids).toEqual([city.id, 31, 32]);
    reply(32, tile([...path, camps[4]]).page);
    expect(ids).toEqual([city.id, 31, 32, 28]);
    reply(28, tile([...path, camps[0]]).page);
    reply(31, tile([...path, camps[3]]).page);
    pan(-2);
    expect(camera.busy.value).toBe(false);
    expect(ids).toHaveLength(4);
  });
  it('streams through the common ancestor and into a different city without a page change', () => {
    const { pending, focus, camera, reply } = load();
    expect([...pending.keys()]).toEqual([next.id]);
    reply(next.id, tile([...branch, next], [east]).page);
    expect(camera.context.value.at(-1)?.id).toBe(next.id);
    expect(focus).toHaveBeenLastCalledWith(undefined);
    reply(east.id, tile(other).page);
    expect(focus.mock.lastCall?.[0].node.id).toBe(east.id);
    camera.viewport({ view: viewAt(address(home)), zoom: 1, track: true });
    expect(focus.mock.lastCall?.[0].node.id).toBe(west.id);
    expect(pending.size).toBe(0);
  });
  it('stops at a vacant address, with no manufactured neighbour', () => {
    const { pending, focus, camera, reply } = load();
    reply(next.id, tile([...branch, next]).page);
    expect(camera.context.value.at(-1)?.id).toBe(next.id);
    expect(focus).toHaveBeenLastCalledWith(undefined);
    expect(pending.size).toBe(0);
  });
  it('rejects a response for a different position and ignores results after changing accounts', () => {
    const { camera, reply } = load();
    reply(next.id, tile([...branch, { ...next, coordinates: { x: 2, y: 0 } }]).page);
    expect(camera.error.value).toBeTruthy();
    expect(camera.cached(next.id)).toBeUndefined();
    const nextCamera = load();
    nextCamera.camera.reset();
    nextCamera.reply(next.id, tile([...branch, next]).page);
    expect(nextCamera.camera.levels.value).toEqual([]);
  });
});

describe('country maps with a common shifted origin', () => {
  it('joins neighbours and preserves every server cell in a round trip', () => {
    for (let x = -4; x <= 0; x++) for (let y = -4; y <= 0; y++) {
      const first = { ...country, map: { ...map, x, y } };
      const second = { ...first, id: 82, coordinates: { x: 0, y: 1 } };
      const start = [root, first];
      const next = placeTile(tile([root, second]));
      expect(atlasSpace(start)).toBeDefined();
      const slots = placeTile(tile(start));
      expect(childAt(placeTile(tile([root], [first])), address(start))).toBe(first);
      expect(sharedEdge(slots, next)).toHaveLength(2);
      for (let i = 0; i < 25; ++i) {
        const p = { x: x + i % 5, y: y + Math.floor(i / 5) };
        const item = { ...region, coordinates: p };
        const tileA = placeTile(tile(start, [item]));
        const where = scenePoint(tileA, p);
        const child = address([...start, item]);
        expect(childAt(tileA, child)).toBe(item);
        expect(above(child)).toEqual(address(start));
        expect(localPoint(tileA, where)).toEqual(p);
        expect(drawAtlas([tileA], levelBounds(root, 1)).items[0].coordinates).toEqual(where);
        expect({ x: child.x / 5, y: child.y / 5 }).toEqual(where);
        expect(tileAt([tileA, next], where)?.node.id).toBe(first.id);
      }
    }
  });
  it('keeps invalid grids and shifted non-country maps outside the continuous layer', () => {
    for (const x of [-5, -2.5, 1]) expect(atlasSpace([root, { ...country, map: { ...map, x } }])).toBeUndefined();
    expect(atlasSpace([root, country, { ...region, map: { ...map, x: 0 } }])).toBeUndefined();
  });
});
