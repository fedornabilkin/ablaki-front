import { beforeEach, expect, it, vi } from 'vitest';
import { loadReachableStores, loadStorageContents, loadStorageList, loadPlacementOptions, loadRecovery } from '../src/services/api/worldStorage';
import { loadEconomyStorage, previewEconomyStorage } from '../src/services/api/worldEconomyStorage';
import { loadWorkspace } from '../src/services/api/worldWorkspace';
import { loadWarehouse, previewWarehouseExpansion } from '../src/services/api/worldWarehouse';

const transport = vi.hoisted(() => ({ readApi: vi.fn(), apiClient: { post: vi.fn() } }));
vi.mock('../src/services/httpClient', () => transport);
beforeEach(() => vi.resetAllMocks());
const respond = (data: unknown) => transport.readApi.mockResolvedValueOnce({ data });
const quote = (terms: object) => ({ data: { quote_id: 'a'.repeat(32), expires_at: 300, server_time: 1, expected_revisions: {}, terms } });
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
  respond(page(1)); respond({ ...page(2), items: [{ ...page(2).items[0], item_code: 'classic-water' }] }); respond(workspace);
  const headers = await loadStorageList(4), view = await loadStorageContents(5);
  expect(view.storage).toEqual(headers[1]);
  expect(view.location?.node_id).toBe(4);
  expect(view.items.map(item => item.item_code)).toEqual([undefined, 'classic-water']);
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
  const terms = { ...data.options[0], capacity_before: 20, storage_id: 2 };
  transport.apiClient.post.mockResolvedValue(quote(terms));
  expect((await previewEconomyStorage(2, 'backpack-1')).terms).toEqual(terms);
  await expect(previewEconomyStorage(5, 'backpack-1')).rejects.toThrow();
  await expect(previewEconomyStorage(2, 'backpack-2')).rejects.toThrow();
});

it('rejects repeated or circular inner storage links across pages', async () => {
  for (const inner of [5, 6]) {
    const a = page(1), b = page(2);
    respond({ ...a, items: [{ ...a.items[0], inner_storage_id: 6 }] });
    respond({ ...b, items: [{ ...b.items[0], inner_storage_id: inner }] });
    await expect(loadStorageContents(5)).rejects.toThrow('storage-changed');
  }
});

const warehouse = { node_id: 22, storage_id: 1, finance_node_id: 8, used: 0, capacity: 20, limit: 200, next_price: '5.0000', writable: true };
it('reads an empty warehouse, an older response without a storage ID and the final slot', async () => {
  respond(warehouse);
  expect(await loadWarehouse(22)).toEqual(warehouse);
  expect(transport.readApi).toHaveBeenCalledWith(expect.stringContaining('nodes/22/warehouse'));
  respond({ ...warehouse, storage_id: undefined, capacity: 200, used: 200, next_price: null });
  expect(await loadWarehouse(22)).toMatchObject({ finance_node_id: 8, next_price: null });
  respond(warehouse);
  await expect(loadWarehouse(8)).rejects.toThrow();
  const denied = { response: { status: 403 } };
  transport.readApi.mockRejectedValueOnce(denied);
  await expect(loadWarehouse(22)).rejects.toBe(denied);
  expect(transport.apiClient.post).not.toHaveBeenCalled();
});

it('only accepts the quoted warehouse, payer, new capacity and exact price', async () => {
  const terms = { node_id: 22, storage_id: 1, finance_node_id: 8, capacity_after: 21, price: '5.0000' };
  const input = { top_up: true };
  transport.apiClient.post.mockResolvedValueOnce(quote(terms));
  expect((await previewWarehouseExpansion(warehouse, input))?.terms).toEqual(terms);
  expect(transport.apiClient.post).toHaveBeenCalledWith(expect.stringContaining('nodes/22/warehouse-expand-preview'), input);
  for (const change of [{ storage_id: 2 }, { node_id: 8 }, { finance_node_id: 22 }, { capacity_after: 22 }, { price: '5.0001' }]) {
    transport.apiClient.post.mockResolvedValueOnce(quote({ ...terms, ...change }));
    expect(await previewWarehouseExpansion(warehouse, input)).toBeNull();
  }
});

it('preserves placement filters, hides unavailable actions and accepts an empty recovery page', async () => {
  const cell = { x: -1, y: 1 };
  respond({ node_id: 4, items: [{ id: 7, name: 'Сундук', icon: 'box', available: false, quantity: 0, requires_crafting: true, input: null }] });
  expect((await loadPlacementOptions(4, cell))[0].input).toBeNull();
  expect(transport.readApi).toHaveBeenCalledWith(expect.stringContaining('nodes/4/placement-options'), { params: cell });
  respond({ items: [], recovery_storage_id: null, writable: true, _meta: { totalCount: 0, perPage: 50, currentPage: 1, pageCount: 0 } });
  expect((await loadRecovery(1)).total).toBe(0);
});

it('keeps the placement group through an icon change and separates catalogue and inventory ids', async () => {
  const stack = { id: 21, name: 'Верстак', icon: 'industry', placement_group: 'equipment', quantity: 1, available: true,
    input: { inventory_id: 21, source_storage_id: 2, destination_storage_id: 6, position: 8, quantity: 1, instance_id: null } };
  const anvil = { id: 21, item_code: 'classic-anvil', name: 'Наковальня', icon: 'bed', placement_group: 'equipment', quantity: 0, requires_crafting: true, available: false, input: null };
  for (const icon of ['industry', 'bed']) {
    respond({ node_id: 4, items: [stack, { ...anvil, icon }] });
    const [owned, missing] = await loadPlacementOptions(4);
    expect(owned.input?.inventory_id).toBe(21);
    expect(missing).toMatchObject({ icon, item_code: 'classic-anvil', placement_group: 'equipment', available: false, input: null });
  }
  respond({ node_id: 4, items: [stack, { ...stack, name: anvil.name, icon: 'bed', id: 32001, input: { ...stack.input, inventory_id: 32001 } }] });
  const [bench, received] = await loadPlacementOptions(4);
  expect(bench.input?.inventory_id).toBe(21);
  expect(received).toMatchObject({ placement_group: 'equipment', input: { inventory_id: 32001 } });
  respond({ node_id: 4, items: [{ ...anvil, placement_group: 'future', available: true, input: stack.input }] });
  await expect(loadPlacementOptions(4)).rejects.toThrow();
  expect(transport.apiClient.post).not.toHaveBeenCalled();
});

it('uses only recognised groups and never infers placement rights from a filter', async () => {
  const base = { name: 'Предмет', icon: 'industry', quantity: 0, requires_crafting: true, available: false, input: null };
  respond({ node_id: 4, items: [{ ...base, id: 1 }, ...['future', 'furnishing', 'nature', 'equipment'].map((placement_group, i) => ({ ...base, id: i + 2, placement_group }))] });
  const options = await loadPlacementOptions(4);
  expect(options.map(item => item.placement_group)).toEqual([null, null, 'furnishing', 'nature', 'equipment']);
  expect(options.every(item => !item.available && !item.input)).toBe(true);
  expect(transport.apiClient.post).not.toHaveBeenCalled();
});

const stock = { ...backpack, id: 11, kind: 'stockpile', node_id: 22, mini: false };
const reachable = { scope: 'reachable', items: [{ ...backpack, mini: false }, stock] };
const warehousePage = (index: number) => ({ ...page(index), storage: stock, location: { node_id: 22, name: 'Склад' }, container: null });

it('includes the first checked page and follows only subsequent pages, not the backpack', async () => {
  respond({ ...reachable, included: warehousePage(1) }); respond(warehousePage(2));
  const result = await loadReachableStores(11);
  expect(result.included?.items.map(i => i.id)).toEqual([41, 42]);
  expect(transport.readApi).toHaveBeenCalledTimes(2);
  expect(transport.readApi).toHaveBeenCalledWith(expect.stringContaining('world/storages'), expect.objectContaining({ params: { scope: 'reachable', include_storage_id: 11 } }));
  expect(transport.readApi).toHaveBeenLastCalledWith(expect.stringContaining('world/storage/11'), { params: { page: 2 } });
});

it('distinguishes legacy headers, revocation and malformed included contents', async () => {
  respond(reachable);
  expect((await loadReachableStores(11)).included).toBeUndefined();
  respond({ scope: 'reachable', items: reachable.items.slice(0, 1), included: null });
  expect((await loadReachableStores(11)).included).toBeUndefined();
  for (const response of [
    { ...reachable, included: null }, { ...reachable, included: page(1) }, { ...reachable, included: warehousePage(2) },
    { ...reachable, items: [], included: warehousePage(1) },
    { ...reachable, included: { ...warehousePage(1), storage: { ...stock, revision: 99 } } },
  ]) {
    respond(response);
    await expect(loadReachableStores(11)).rejects.toThrow();
  }
  expect(transport.readApi).toHaveBeenCalledTimes(7);
});

it('reads the whole backpack including subsequent pages and rejects an intervening change', async () => {
  const packPage = (i: number) => ({ ...page(i), storage: backpack, container: null, location: null });
  respond(packPage(1)); respond(packPage(2));
  expect((await loadStorageContents(2)).items.map(i => i.id)).toEqual([41, 42]);
  respond(packPage(1)); respond({ ...packPage(2), storage: { ...backpack, revision: 2 } });
  await expect(loadStorageContents(2)).rejects.toThrow('storage-changed');
});
