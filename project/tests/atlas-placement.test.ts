import { expect, it } from 'vitest';
import { canPreviewBuilding, selectedFreeCell } from '../src/entities/world/placement';
import type { WorldMapData, WorldNode } from '../src/entities/world/types';

const build = { code: 'build', allowed: true, reasons: [] };
const camp = { type: 'PLOT', status: 'active', owned_by_me: true, actions: [build], details: { plot_kind: 'campsite' } } as WorldNode;

it('requires active camp ownership and explicit permission for a building preview', () => {
  expect(canPreviewBuilding(camp)).toBe(true);
  for (const change of [{ owned_by_me: false }, { can_contain_nodes: false }, { status: 'paused' }, { details: {} },
    { actions: [] }, { actions: [{ ...build, allowed: false }] }, { actions: [build, { ...build, code: 'open', allowed: false }] }]) {
    expect(canPreviewBuilding({ ...camp, ...change })).toBe(false);
  }
});

it('accepts the open cutout of a workshop but rejects its other cells, equipment and unsold land', () => {
  const footprint = [[-1, 0], [1, 0], [1, 1], [0, 1], [0, 2], [-1, 2]].map(([x, y]) => ({ x, y }));
  const used = [{ x: -1, y: 0 }, { x: 0, y: 0 }, { x: -1, y: 1 }, { x: 1, y: 1 }];
  const free = { x: 0, y: 1 };
  const map: WorldMapData = { node_id: 7, can_expand: false, items: [{ ...camp, footprint, coordinates: used[0] }],
    equipment_cells: [used[3]], cells: [...[free, ...used].map(p => ({ ...p, state: 'open' as const })), { x: 2, y: 1, state: 'discovered' }] };
  for (const p of [...used, { x: 2, y: 1 }, { x: 2, y: 2 }]) expect(selectedFreeCell([p], map)).toBeNull();
  expect(selectedFreeCell([free], map)).toEqual(free);
  expect(selectedFreeCell([], map)).toBeNull();
  expect(selectedFreeCell([free, free], map)).toBeNull();
});
