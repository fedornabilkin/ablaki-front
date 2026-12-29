import { expect, it } from 'vitest';
import { cellCapabilities, cellControls } from '../src/entities/world/atlasCellControls';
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


it('keeps build, items, survey and navigation independent on the current cell', () => {
  const node = { ...camp, id: 7, permissions: { storage: true, manage: true } };
  const point = { x: -1, y: 0 };
  const map = { node_id: 7, can_expand: true, exploration: { allowed: true }, items: [], cells: [{ ...point, state: 'open' }] } as WorldMapData;
  const input = { node, map, point, writable: true, storage: true, centre: false, virtual: false, selected: false,
    occupiedByNode: false, equipment: false, open: true };
  const state = { locked: false, openObject: false, zoom: false };
  const buttons = (changes: Partial<typeof input>) => cellControls(cellCapabilities({ ...input, ...changes }), state).map(c => c.code);
  expect(buttons({})).toEqual(['object', 'item', 'clear']);
  expect(buttons({ node: { ...node, can_contain_nodes: false } })).toEqual(['item', 'clear']);
  expect(buttons({ storage: false })).toEqual(['object', 'clear']);
  for (const change of [{ centre: true }, { equipment: true }, { virtual: true }, { selected: true },
    { occupiedByNode: true }, { writable: false }, { map: { ...map, node_id: 8 } }]) expect(buttons(change)).toEqual(['clear']);
  const survey = { action: { icon: 'coins', label: 'Купить' }, progress: 'Покупаем', busy: true, canEnter: true };
  const virtual = cellCapabilities({ ...input, virtual: true });
  const controls = cellControls(virtual, { ...state, survey, zoom: true });
  expect(controls.map(c => c.code)).toEqual(['survey', 'zoom', 'clear']);
  expect(controls[0]).toMatchObject({ progress: 'Покупаем', disabled: true });
  expect(controls[1].disabled).toBe(true);
  expect(cellControls(cellCapabilities({ ...input, selected: true }), { ...state, survey, openObject: true }).map(c => c.code)).toEqual(['open', 'clear']);
});
