import { describe, expect, it } from 'vitest';
import { homeSettlement, landmark, limitView, settlementId, settlementMap, spacing, visibleMarkers } from '../src/entities/demo/settlement';
import { parseWorldNode, parseWorldScreen } from '../src/services/api/world';

const node = (id: number, x: number, y: number) => parseWorldNode({
  id, parent_id: 1, root_id: 1, type: 'BUILDING', status: 'active', visibility: 'public', child_count: 0,
  name: 'Дом ' + id, revision: 1, coordinates: { x, y }, details: {}, actions: [],
  permissions: { manage: false, administer: false, storage: false },
});
describe('settlement projection', () => {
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
  it('preserves Cartesian distances and groups coincident sites without losing owners or ids', () => {
    const result = settlementMap([node(2, -3, 5), { ...node(3, 0, 4), owned_by_me: true },
      { ...node(4, -3, 5), is_here: true }, { ...node(5, 1, 1), status: 'archived' }]);
    expect(result.entries.map(e => e.node.id)).toEqual([2, 3, 4]);
    expect(result.first?.node.id).toBe(4);
    expect(result.markers).toHaveLength(2);
    const [left, right] = result.markers;
    expect(left.nodes.map(n => n.id)).toEqual([2, 4]);
    expect(right.x - left.x).toBe(spacing * 3);
    expect(right.y - left.y).toBe(spacing);
    expect(visibleMarkers(result.markers, { x: left.x - 100, y: left.y, width: 200, height: 140 })).toEqual([left]);
  });
  it('works on empty and sparse levels without enumerating empty cells', () => {
    expect(settlementMap([])).toMatchObject({ entries: [], markers: [] });
    const result = settlementMap([node(2, -1000000, 0), node(3, 1000000, 0)]);
    expect(result.markers).toHaveLength(2);
    expect(result.markers[1].x - result.markers[0].x).toBe(2000000 * spacing);
    expect(limitView(result.area, { x: -120, y: 9999, width: 490, height: 350 })).toMatchObject({ x: 0, y: result.area.height - 350 });
  });
  it('uses the game model to draw renamed buildings and construction sites', () => {
    const renamed = node(9, 1, 1);
    expect(landmark({ ...renamed, details: { building_kind: 'mine' } })).toBe('mine');
    expect(landmark({ ...renamed, extensions: ['market'] })).toBe('market');
    expect(landmark({ ...renamed, type: 'PLOT', details: { plot_kind: 'square' } })).toBe('square');
    expect(landmark({ ...renamed, status: 'constructing' })).toBe('site');
  });
  it('accepts a single positive node id or the default home', () => {
    expect(settlementId(undefined)).toBeNull();
    expect(settlementId('9')).toBe(9);
    for (const id of [null, '0', '-1', '1e3', '2147483648', ['1', '2']]) expect(() => settlementId(id)).toThrow();
  });
});
