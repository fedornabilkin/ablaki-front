import { describe, expect, it, vi } from 'vitest';
import { campSigns, hasCentre, atlasBounds, atlasTile, boundaryLink, drawAtlas, localPoint, neighbours, scenePoint, sharedEdge, tileAt } from '../src/entities/world/campAtlas';
import { buildMapScene, plotAt, plotCenter, plotPaths, plotState } from '../src/entities/world/mapScene';
import type { WorldNode, WorldScreen } from '../src/entities/world/types';
import { atlasScreens } from '../src/services/atlasScreens';

const bounds = { x: -2, y: -2, width: 5, height: 5 };
function camp(id: number, x: number, y: number) {
  return { id, root_id: 1, parent_id: 4, type: 'PLOT', details: { plot_kind: 'campsite' }, status: 'active',
    coordinates: { x, y }, map: bounds } as WorldNode;
}
const city = { ...camp(4, 0, 0), type: 'SETTLEMENT' as const };
function screen(node: WorldNode, items: WorldNode[] = []) {
  return { navigation: { node, breadcrumbs: [city, node] }, map: { node_id: node.id, bounds: node.map,
    items, cells: [], can_expand: true } } as WorldScreen;
}
const home = camp(10, -1, 0);
const first = atlasTile(screen(home))!;
const west = camp(11, -2, 0);
const second = atlasTile(screen(west), first, west)!;

describe('continuous settlement coordinates', () => {
  it('finds a garden and shelter on opposite sides of an entirely unexplored seam', () => {
    const garden = { ...camp(21, 0, 0), label: 'Огород', details: { plot_kind: 'garden' }, parent_id: home.id };
    const shelter = { ...camp(22, 0, 1), type: 'BUILDING' as const, label: 'Шалаш',
      details: { shelter_instance_id: 3 }, parent_id: home.id };
    const other = { ...shelter, id: 23, coordinates: { x: 1, y: 0 }, details: {} };
    const inside = (n: WorldNode) => {
      const page = screen(n);
      page.navigation!.breadcrumbs = [city, home, n];
      return page;
    };
    const campPage = screen(home, [other, garden, shelter]);
    expect(boundaryLink(home, campPage.map!)).toEqual({ to: '/world/atlas/21?edge=22', label: 'Огород ↔ Шалаш' });
    const origin = atlasTile(inside(garden))!;
    expect(neighbours(origin, campPage).neighbours).toEqual([other, shelter]);
    const north = atlasTile(inside(shelter), origin, shelter)!;
    expect(north.offset).toEqual({ x: 0, y: 5 });
    expect(sharedEdge(origin, north)).toEqual([{ x: -2, y: 3 }, { x: 3, y: 3 }]);
    expect(sharedEdge(north, origin)).toEqual(sharedEdge(origin, north));
    expect(sharedEdge(first, second)).toEqual([{ x: -2, y: -2 }, { x: -2, y: 3 }]);
    expect(neighbours(north, campPage).neighbours).toEqual([garden]);
    const grid = buildMapScene([], [], atlasBounds(origin)).grid;
    grid.regions = [origin.bounds, north.bounds];
    for (let x = -2; x <= 2; x++) {
      expect(plotState(grid, { x, y: 2 })).toBe('closed');
      expect(plotState(grid, { x, y: 3 })).toBe('closed');
      expect(localPoint(north, { x, y: 3 })).toEqual({ x, y: -2 });
    }
    expect(plotState(grid, { x: 3, y: 3 })).toBeUndefined();
  });

  it('keeps space for empty cells and skips non-territorial objects or mismatched sizes', () => {
    const garden = { ...camp(32, -1, 0), parent_id: home.id, details: { plot_kind: 'garden' } };
    const next = { ...garden, id: 33, coordinates: { x: 0, y: 0 } };
    for (const change of [{ type: 'BED' as const }, { type: 'ROOM' as const }, { type: 'CHEST' as const },
      { coordinates: { x: 1, y: 0 } }, { coordinates: { x: 0, y: 1 } }, { map: { ...bounds, height: 2 } },
      { footprint: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 1 }, { x: 0, y: 1 }] }]) {
      expect(boundaryLink(home, screen(home, [garden, { ...next, ...change }]).map!)).toBeUndefined();
    }
    const outline = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    expect(boundaryLink(home, screen(home, [garden, { ...next, footprint: outline }]).map!)?.to).toBe('/world/atlas/32?edge=33');
  });

  it('can offer a real pair in the same settlement when the current camp stands alone', () => {
    const lone = camp(89, 2, 0);
    const parent = screen(city, [lone, west, home]);
    expect(neighbours(atlasTile(screen(lone))!, parent).neighbours).toEqual([]);
    expect(boundaryLink(city, parent.map!)?.to).toBe('/world/atlas/11?edge=10');
  });
  it('joins only unambiguous edges of visible active camps from the same world and settlement', () => {
    const sides = [west, camp(12, 0, 0), camp(13, -1, 1), camp(14, -1, -1)];
    const other = [camp(15, 0, -1), camp(16, 1, 0), { ...camp(17, -2, 0), status: 'archived' }];
    expect(neighbours(first, screen(city, [home, ...other, ...sides])).neighbours).toEqual(sides);
    for (const change of [{ parent_id: 2 }, { root_id: 5 }, { details: {} }, { status: 'archived' },
      { map: { ...bounds, width: 4 } }, { map: { ...bounds, x: -1 } }]) {
      const altered = { ...west, ...change };
      expect(neighbours(first, screen(city, [home, altered])).neighbours).toEqual([]);
      expect(atlasTile(screen(altered), first, west)).toBeUndefined();
    }
    expect(neighbours(first, screen(city, [home, west, camp(90, -2, 0)]))).toEqual({ neighbours: [], incompatible: true });
    expect(atlasTile(screen({ ...west, coordinates: { x: -2, y: 1 } }), first, west)).toBeUndefined();
  });

  it('round-trips 625 cells, including negative axes, independently of load order', () => {
    const tiles = [];
    for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
      const node = camp(100 + tiles.length, x, y);
      tiles.push(atlasTile(screen(node), first, node)!);
    }
    const grid = buildMapScene([], [], atlasBounds(first)).grid;
    const visited = new Set<string>();
    for (const tile of tiles) for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
      const p = scenePoint(tile, { x, y });
      visited.add(p.x + ',' + p.y);
      expect(tileAt(tiles, p)).toBe(tile);
      expect(localPoint(tile, p)).toEqual({ x, y });
      expect(plotAt(grid, plotCenter(grid, p))).toEqual(p);
    }
    expect(visited.size).toBe(625);
  });

  it('does not fill the gaps and resolves the exact shared boundary once', () => {
    const scene = buildMapScene([], [], atlasBounds(first));
    const grid = scene.grid;
    grid.regions = [first.bounds];
    expect(plotState(grid, { x: -3, y: 0 })).toBeUndefined();
    grid.regions.push(second.bounds);
    const paths = plotPaths(grid, { ...scene.area, x: 0, y: 0 }, { x: 0, y: 0 });
    expect(paths.cells).toHaveLength(50);
    for (let y = -2; y <= 2; y++) {
      const boundary = plotCenter(grid, { x: -2.5, y });
      expect(plotAt(grid, boundary)).toEqual({ x: -2, y });
      expect(plotAt(grid, { ...boundary, x: boundary.x - .01 })).toEqual({ x: -3, y });
    }
  });

  it('moves ground, footprints and equipment for display only', () => {
    const cabin = { ...camp(90, 0, 0), parent_id: west.id, footprint: [{ x: 0, y: 0 }, { x: 1, y: 0 }] };
    const source = screen(west, [cabin]);
    source.map!.cells.push({ x: -1, y: 2, state: 'open' });
    source.map!.equipment_cells = [{ x: 1, y: 2, name: 'Стол' }];
    const map = drawAtlas([first, atlasTile(source, first, west)!]);
    expect(map.items[0]).toMatchObject({ parent_id: west.id, coordinates: { x: -5, y: 0 }, footprint: [{ x: -5, y: 0 }, { x: -4, y: 0 }] });
    expect(map.cells).toEqual([{ x: -6, y: 2, state: 'open' }]);
    expect(map.equipment_cells).toEqual([{ x: -4, y: 2, name: 'Стол' }]);
    expect(cabin.coordinates.x).toBe(0);
    expect(source.map!.equipment_cells[0].x).toBe(1);
    expect(map.can_expand).toBe(false);
  });
});

describe('atlas reads', () => {
  it('does not repeat a denied preload on the next gesture, but permits an explicit read', async () => {
    const fetch = vi.fn(async () => screen(home)).mockRejectedValueOnce({ response: { status: 403 } });
    const reads = atlasScreens(fetch);
    const preload = () => new Promise<WorldScreen | undefined>(resolve => reads.preload(home.id, resolve));
    await expect(preload()).resolves.toBeUndefined();
    reads.preload(home.id);
    await expect(preload()).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
    await expect(reads.read(home.id)).resolves.toEqual(screen(home));
    await expect(preload()).resolves.toEqual(screen(home));
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('expires denied preloads and ignores a late denial after invalidation', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(0);
    try {
      const denied = { response: { status: 403 } };
      const late = Promise.withResolvers<WorldScreen>();
      const fetch = vi.fn(async () => screen(home)).mockRejectedValueOnce(denied).mockReturnValueOnce(late.promise);
      const reads = atlasScreens(fetch);
      const preload = () => new Promise<WorldScreen | undefined>(resolve => reads.preload(home.id, resolve));
      await expect(preload()).resolves.toBeUndefined();
      clock.mockReturnValue(16000);
      const stale = preload();
      expect(fetch).toHaveBeenCalledTimes(2);
      reads.invalidate(home.id);
      await expect(preload()).resolves.toEqual(screen(home));
      late.reject(denied);
      await expect(stale).resolves.toBeUndefined();
      await expect(preload()).resolves.toEqual(screen(home));
      expect(fetch).toHaveBeenCalledTimes(3);
    } finally { clock.mockRestore(); }
  });
  it('limits background work to two, shares pending requests and skips queued work on navigation', async () => {
    const fetch = vi.fn(async (id: number) => screen(camp(id, 0, 0)));
    const reads = atlasScreens(fetch);
    for (const id of [1, 2, 3, 4, 5]) reads.preload(id);
    expect(fetch).toHaveBeenCalledTimes(2);
    const urgent = reads.read(4);
    reads.discardQueue();
    expect((await urgent).navigation?.node.id).toBe(4);
    await reads.read(1);
    expect(fetch.mock.calls).toEqual([[1], [2], [4]]);
  });
  it('discards cached pages and speculative reads that predate construction work', async () => {
    const fetch = vi.fn(async () => screen(home));
    const reads = atlasScreens(fetch);
    const pending = reads.read(home.id);
    reads.invalidate(home.id);
    await Promise.all([pending, reads.read(home.id)]);
    await reads.read(home.id);
    reads.invalidate(home.id);
    await reads.read(home.id);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it('retries failed reads, expires results and isolates sessions', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(0);
    try {
      const fetch = vi.fn(async () => screen(home)).mockRejectedValueOnce(new Error('offline'));
      const reads = atlasScreens(fetch);
      await expect(reads.read(home.id)).rejects.toThrow('offline');
      await reads.read(home.id);
      await reads.read(home.id);
      expect(fetch).toHaveBeenCalledTimes(2);
      clock.mockReturnValue(16000);
      await reads.read(home.id);
      reads.dispose();
      await atlasScreens(fetch).read(home.id);
      expect(fetch).toHaveBeenCalledTimes(4);
    } finally { clock.mockRestore(); }
  });
});

it.each([[1,0],[-1,0],[0,1],[0,-1]])('paints one public camp sign at the midpoint %i/%i', (x,y) => {
  const campB = camp(82, home.coordinates.x + x, y);
  const next = atlasTile(screen(campB), first, campB)!;
  expect(campSigns([first, next, first])).toEqual([{ x:x*2.5, y:y*2.5, angle:x ? 1 : -1 }]);
  expect(campSigns([first])).toEqual([]);
  expect(campSigns([next, first])).toEqual(campSigns([first,next]));
  next.node.actions = [{ code:'open', allowed:false }] as WorldNode['actions'];
  expect(campSigns([first, next])).toEqual([]);
});

it('uses the original object for the centre and respects existing occupants and equipment', () => {
  const house = { ...camp(28, 1, 0), type: 'BUILDING' as const, parent_id: home.id };
  const page = screen(house);
  page.navigation!.breadcrumbs = [city, home, house];
  const tile = atlasTile(page)!;
  expect(hasCentre(tile)).toBe(true); // Legacy API
  tile.map.centre_node_id = null;
  expect(hasCentre(tile)).toBe(false);
  tile.map.centre_node_id = 33;
  expect(hasCentre(tile)).toBe(false);
  tile.map.centre_node_id = house.id;
  tile.map.cells = [{ x: 0, y: 0, state: 'discovered' }];
  expect(hasCentre(tile)).toBe(false);
  tile.map.cells[0].state = 'open';
  expect(hasCentre(tile)).toBe(true);
  tile.map.items.push({ ...house, id: 33, coordinates: { x: 0, y: 0 } });
  expect(hasCentre(tile)).toBe(false);
  tile.map.items = [];
  tile.map.equipment_cells = [{ x:0, y:0 }] as typeof tile.map.equipment_cells;
  expect(hasCentre(tile)).toBe(false);
});
