import { beforeEach, expect, it, vi } from 'vitest';
import { loadStorageContents, loadStorageList, loadPlacementOptions, loadRecovery } from '../src/services/api/worldStorage';
import { loadEconomyStorage } from '../src/services/api/worldEconomyStorage';
import { loadWorkspace } from '../src/services/api/worldWorkspace';

const transport = vi.hoisted(() => ({ readApi: vi.fn(), apiClient: { post: vi.fn() } }));
vi.mock('../src/services/httpClient', () => transport);
beforeEach(() => vi.resetAllMocks());
const respond = (data: unknown) => transport.readApi.mockResolvedValueOnce({ data });
const backpack = { id: 2, kind: 'backpack', name: 'Рюкзак', capacity: 20, node_id: null, container_inventory_id: null, revision: 1 };
const chest = { ...backpack, id: 5, name: 'Сундук', kind: 'chest', container_inventory_id: 31 };
const page = (index: number) => ({
  storage: chest, writable: true, server_time: 1,
  items: [{ id: 40 + index, item_id: 1, name: 'Вода', icon: 'water', position: index + 2, quantity: 3, revision: 1, instances: [], inner_storage_id: null }],
  slots: [], location: { node_id: 4, name: 'Дом' }, container: { durability: 4, max_durability: 5 },
  _meta: { currentPage: index, totalCount: 2, pageCount: 2, perPage: 1 },
});
const workspace = { node_id: 4, name: 'Дом', storages: [backpack, chest].map(row => ({ ...row, output_allowed: true })),
  recipes: [], equipment: [], recipe_id: null, server_time: 1, writable: true };

it('retains the chest link, location and gaps in a complete grid and uses the same workspace references', async () => {
  respond({ items: [backpack, chest] });
  respond(page(1)); respond(page(2)); respond(workspace);
  const headers = await loadStorageList(4), view = await loadStorageContents(5);
  expect(view.storage).toEqual(headers[1]);
  expect(view.location?.node_id).toBe(4);
  expect(view.items.map(item => item.position)).toEqual([3, 4]);
  expect((await loadWorkspace(4)).storages).toEqual(workspace.storages);
});

it.each([
  ['different storage', { storage: { ...chest, id: 6 } }],
  ['moved chest', { location: { node_id: 9, name: 'Склад' } }],
  ['wrong page', { _meta: { ...page(2)._meta, currentPage: 1 } }],
  ['replaced container', { storage: { ...chest, container_inventory_id: 32 } }],
])('rejects a mixed grid with the same revision and %s', async (_label, change) => {
  respond(page(1)); respond({ ...page(2), ...change });
  await expect(loadStorageContents(5)).rejects.toThrow();
});

it('rejects duplicate storage IDs, two storages for one chest and a workshop at another node', async () => {
  respond({ items: [backpack, backpack] });
  await expect(loadStorageList(4)).rejects.toThrow();
  respond({ ...workspace, storages: [...workspace.storages, { ...workspace.storages[1], id: 6 }] });
  await expect(loadWorkspace(4)).rejects.toThrow();
  respond(workspace);
  await expect(loadWorkspace(8)).rejects.toThrow();
});

it('binds paid expansion options to the requested storage', async () => {
  const data = { storage_id: 2, kind: 'backpack', capacity: 20, writable: true,
    options: [{ code: 'backpack-1', slots: 1, capacity_after: 21, price_cr: '0.0001' }] };
  respond(data);
  expect((await loadEconomyStorage(2)).options[0]).toMatchObject({ price: '0.0001', after: 21 });
  respond(data);
  await expect(loadEconomyStorage(3)).rejects.toThrow();
});

it('preserves placement filters, hides unavailable actions and accepts an empty recovery page', async () => {
  const cell = { x: -1, y: 1 };
  respond({ node_id: 4, items: [{ id: 7, name: 'Сундук', icon: 'box', available: false, quantity: 0, requires_crafting: true, input: null }] });
  expect((await loadPlacementOptions(4, cell))[0].input).toBeNull();
  expect(transport.readApi).toHaveBeenCalledWith(expect.stringContaining('nodes/4/placement-options'), { params: cell });
  respond({ items: [], recovery_storage_id: null, writable: true, _meta: { totalCount: 0, perPage: 50, currentPage: 1, pageCount: 0 } });
  expect((await loadRecovery(1)).total).toBe(0);
});
