import { homeSettlement, settlementId } from '../src/entities/demo/settlement';
import { describe, expect, it } from 'vitest';
import { landmark, limitView, mapLayer, plotAt, plotCenter, plotPaths, plotState, rowHeight, buildMapScene, spacing, visibleMarkers, zoomView } from '../src/entities/world/mapScene';
import { linkedCell, mapRange, mapTargets } from '../src/entities/world/mapSelection';
import { parseWorldNode, parseWorldScreen } from '../src/services/api/world';

const node = (id: number, x: number, y: number) => parseWorldNode({
  id, parent_id: 1, root_id: 1, type: 'BUILDING', status: 'active', visibility: 'public', child_count: 0,
  name: 'Дом ' + id, revision: 1, coordinates: { x, y }, details: {}, actions: [],
  permissions: { manage: false, administer: false, storage: false },
});
describe('settlement projection', () => {
  it('moves a bounded layer until the viewport leaves it, then renders at the final zoom', () => {
    const view = { x: 200, y: 120, width: 500, height: 400 };
    const layer = mapLayer(view, 1, false);
    expect(layer.bounds.width).toBeLessThan(2 * view.width);
    expect(layer.bounds.height).toBeLessThan(2 * view.height);
    const shifted = { ...view, x: 255, y: 110 };
    expect(mapLayer(shifted, 1, true, layer)).toBe(layer);
    expect(mapLayer(shifted, 1, false, layer)).toBe(layer);
    const distant = { ...view, x: 10000000 };
    const next = mapLayer(distant, 1, true, layer);
    expect(next.bounds.x).toBeLessThanOrEqual(distant.x);
    expect(next.bounds.x + next.bounds.width).toBeGreaterThanOrEqual(distant.x + distant.width);
    const closer = { ...shifted, width: 400, height: 320 };
    expect(mapLayer(closer, 1.25, true, layer)).toBe(layer);
    expect(mapLayer(closer, 1.25, false, layer).scale).toBe(1.25);
    expect(mapLayer({ ...view, width: 1000, height: 800 }, .5, true, layer).scale).toBe(.5);
  });
  it('keeps the cursor anchored, follows a moving pinch centre and clamps at the edge', () => {
    const area = { width: 1200, height: 900 };
    const initial = { x: 200, y: 120, width: 500, height: 400 };
    const point = { x: .25, y: .75 };
    const closer = zoomView(area, initial, 2, point);
    expect(closer).toEqual({ x: 262.5, y: 270, width: 250, height: 200 });
    expect(zoomView(area, closer, .5, point)).toEqual(initial);
    expect(zoomView(area, initial, 2, point, { x: .5, y: .5 })).toEqual({ ...closer, x: 200, y: 320 });
    expect(zoomView(area, initial, .5, point)).toMatchObject({ x: 75, y: 0 });
    expect(zoomView(area, initial, .25, point)).toMatchObject({ x: -400, y: -350 });
  });
  it('finds the settlement on the home path without traversing unrelated branches', () => {
    const branch = (id: number, type: string, parent_id: number | null, children: unknown[] = []) => ({
      ...node(id, 0, 0), type, parent_id, children, children_loaded: true, child_count: children.length,
      map: { x: 0, y: 0, width: 1, height: 1, cells: [], can_expand: false },
    });
    const data = {
      contract_version: 1, tree_version: 2, server_time: 1, focus_id: 5,
      capabilities: { contract_version: 1, schema_ready: true, world_read: true, world_write: false, storage_v2: true, economy_tick: false },
      world: branch(1, 'WORLD', null, [
        branch(2, 'SETTLEMENT', 1),
        branch(3, 'SETTLEMENT', 1, [branch(4, 'PLOT', 3, [branch(5, 'BUILDING', 4)])]),
      ]),
    };
    expect(homeSettlement(parseWorldScreen(data, null))).toBe(3);
    expect(homeSettlement(parseWorldScreen({ ...data, focus_id: 3 }, null))).toBeNull();
    expect(homeSettlement(parseWorldScreen({ ...data, focus_id: 1 }, null))).toBeNull();
  });
  it('projects both world axes onto diagonals and groups coincident sites without changing world coordinates', () => {
    const result = buildMapScene([node(2, -3, 5), { ...node(3, 0, 4), owned_by_me: true },
      { ...node(4, -3, 5), is_here: true }, { ...node(5, 1, 1), status: 'archived' }]);
    expect(result.entries.map(e => e.node.id)).toEqual([2, 3, 4]);
    expect(result.first?.node.id).toBe(4);
    expect(result.markers.size).toBe(2);
    const [left, right] = result.markers.values();
    expect(left.nodes.map(n => n.id)).toEqual([2, 4]);
    expect(right.x - left.x).toBe(spacing * 2);
    expect(right.y - left.y).toBe(rowHeight * 4);
    expect(result.entries[0].node.coordinates).toEqual({ x: -3, y: 5 });
    expect(visibleMarkers(result.markers, { x: left.x - 100, y: left.y, width: 200, height: 140 })).toEqual([left]);
  });
  it('works on empty and sparse levels without enumerating empty cells', () => {
    expect(buildMapScene([]).markers.size).toBe(0);
    const result = buildMapScene([node(2, -1000000, 0), node(3, 1000000, 0)]);
    expect(result.markers.size).toBe(2);
    expect(result.entries[1].marker.x - result.entries[0].marker.x).toBe(2000000 * spacing);
    expect(limitView(result.area, { x: -120, y: result.area.height, width: 490, height: 350 })).toMatchObject({ x: 0, y: result.area.height - 350 });
  });
  it('includes unoccupied land in camera bounds without creating extra landmarks', () => {
    const result = buildMapScene([node(2, 0, 0)], [
      { x: 0, y: 0, state: 'open' }, { x: 20, y: 1, state: 'discovered' },
    ]);
    expect(result.area.width).toBeGreaterThan(21 * spacing);
    expect(result.markers.size).toBe(1);
    const marker = result.first!.marker;
    expect(visibleMarkers(result.markers, { x: marker.x, y: marker.y + rowHeight - 1, width: 10, height: 10 })).toEqual([marker]);
    expect(visibleMarkers(result.markers, { x: marker.x, y: marker.y + rowHeight + 1, width: 10, height: 10 })).toEqual([]);
  });
  it('tiles the whole map including a hole between purchased plots, with stable coordinates after exploration and purchase', () => {
    const bounds = { x: -1, y: -1, width: 3, height: 3 };
    const centre = { x: 0, y: 0 };
    const ring = Array.from({ length: 9 }, (_, i) => ({ x: i % 3 - 1, y: Math.floor(i / 3) - 1, state: 'open' as const }))
      .filter(p => p.x || p.y);
    const { grid } = buildMapScene([], ring, bounds);
    const pixel = plotCenter(grid, centre);
    for (const state of ['closed', 'discovered', 'open'] as const) {
      const current = buildMapScene([], state === 'closed' ? ring : [...ring, { ...centre, state }], bounds);
      const paths = plotPaths(current.grid, { ...centre, ...current.area }, centre);
      expect((paths.open + paths.discovered + paths.closed).match(/M/g)).toHaveLength(9);
      expect(paths[state]).toContain(`M${pixel.x} ${pixel.y}m`);
      expect(plotState(current.grid, centre)).toBe(state);
      expect(plotAt(current.grid, pixel)).toEqual(centre);
    }
    for (const neighbour of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 1 }]) {
      const next = plotCenter(grid, neighbour);
      const along = (t: number) => ({ x: pixel.x + (next.x - pixel.x) * t, y: pixel.y + (next.y - pixel.y) * t });
      expect(plotAt(grid, along(.4999))).toEqual(centre);
      expect(plotAt(grid, along(.5001))).toEqual(neighbour);
      expect([centre, neighbour]).toContainEqual(plotAt(grid, along(.5)));
    }
    expect(plotAt(grid, plotCenter(grid, { x: 2, y: 0 }))).toBeUndefined();
  });
  it('limits even an entirely unexplored world to the visible patch with local SVG coordinates', () => {
    const { grid } = buildMapScene([], [], { x: -1000000, y: -1000000, width: 2000001, height: 2000001 });
    const centre = plotCenter(grid, { x: -970000, y: 999900 });
    const view = { x: centre.x - 150, y: centre.y - 100, width: 300, height: 200 };
    const paths = plotPaths(grid, view, view);
    expect(paths.closed).toContain('M150 100m');
    expect(paths.closed.match(/M/g)!.length).toBeLessThan(20);
    expect(paths.edges).not.toBe('');
    expect(paths.open + paths.discovered).toBe('');
  });
  it('only links a single integer coordinate inside the loaded map', () => {
    const bounds = { x: -2, y: 3, width: 4, height: 2 };
    expect(linkedCell('-2,4', bounds)).toEqual({ x: -2, y: 4 });
    for (const value of ['2,4', '0,5', '-3,3', '0,2', '1.0,3', '0,3,4', ['1,3'], undefined]) {
      expect(linkedCell(value, bounds)).toBeUndefined();
    }
    expect(linkedCell('1,3')).toBeUndefined();
  });
  it('finds the exploration frontier and limits selections on a sparse board', () => {
    const bounds = { x: -1000000, y: -1000000, width: 2000001, height: 2000001 };
    const cells = mapTargets(bounds, [{ x: 999999, y: 1, state: 'open' }, { x: 0, y: 1000000, state: 'discovered' }]);
    expect(cells).toHaveLength(15);
    expect(cells).toContainEqual({ x: 1000000, y: 1 });
    expect(cells).not.toContainEqual({ x: 1, y: 1000000 });
    const a = { x: 1000000, y: 1000000 }, b = { x: -1000000, y: -1000000 };
    expect(mapRange(a, b, null, p => p.x !== b.x, 2)).toEqual([
      { x: -999999, y: b.y }, { x: -999998, y: b.y },
    ]);
    expect(mapRange(a, b, cells, p => p.y > 1, 100)).toEqual([{ x: 999999, y: 2 }, { x: 0, y: 1000000 }]);
  });
  it('matches player plots by their server resource, even with custom labels', () => {
    for (const resource of ['forest', 'meadow', 'stone', 'sand', 'clay', 'water']) {
      const plot = parseWorldNode({ ...node(3, 0, 0), type: 'PLOT', label: 'Лесной участок', extensions: ['mining'],
        details: { plot_kind: null, resource_kind: resource === 'water' ? 'water-source' : resource + '-plot' } });
      expect(landmark(plot)).toBe(resource);
    }
    expect(landmark({ ...node(4, 0, 0), type: 'PLOT', label: 'Лесной участок', extensions: ['mining'] })).toBeNull();
  });
  it('distinguishes public resource sites even when they share the mining extension', () => {
    for (const resource of ['forest', 'stone', 'water']) {
      expect(landmark({ ...node(3, 0, 0), code: 'npc-bot-' + resource, extensions: ['mining'] })).toBe(resource);
    }
  });
  it('uses the game model to draw renamed buildings and construction sites', () => {
    const renamed = node(9, 1, 1);
    expect(landmark({ ...renamed, details: { building_kind: 'mine' } })).toBe('mine');
    expect(landmark({ ...renamed, extensions: ['market'] })).toBe('market');
    expect(landmark({ ...renamed, type: 'PLOT', details: { plot_kind: 'square' } })).toBe('square');
    expect(landmark({ ...renamed, status: 'constructing' })).toBe('site');
  });
  it('distinguishes real plot types and does not infer a building from a label or ownership', () => {
    const base = { ...node(2, 1, 0), label: 'Дом', owned_by_me: true };
    expect(landmark(base)).toBeNull();
    expect(landmark({ ...base, type: 'PLOT' })).toBeNull();
    expect(landmark({ ...base, type: 'ROOM' })).toBe('room');
    expect(landmark({ ...base, type: 'PLACE' })).toBeNull();
    expect(landmark({ ...base, type: 'PLOT', details: { plot_kind: 'dump' } })).toBe('dump');
    expect(landmark({ ...base, type: 'PLOT', details: { plot_kind: 'campsite' } })).toBe('camp');
    expect(landmark({ ...base, type: 'BUILDING', details: { building_kind: 'shelter' } })).toBe('shelter');
    expect(landmark({ ...base, type: 'BUILDING', extensions: ['kitchen'] })).toBe('kitchen');
    expect(landmark({ ...base, status: 'destroyed', details: { building_kind: 'house' } })).toBeNull();
  });
  it('accepts a single positive node id or the default home', () => {
    expect(settlementId(undefined)).toBeNull();
    expect(settlementId('9')).toBe(9);
    for (const id of [null, '0', '-1', '1e3', '2147483648', ['1', '2']]) expect(() => settlementId(id)).toThrow();
  });
});
