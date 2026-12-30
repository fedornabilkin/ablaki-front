import { effectScope, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSimpleWorldCommand } from '../src/hooks/useSimpleWorldCommand';
import { useWorldCommand } from '../src/hooks/useWorldCommand';
import { isWorldCommandPath } from '../src/services/api/world';
import { loadNodeEconomy, previewBudgetCollection } from '../src/services/api/worldEconomy';
import { parseEconomyStorage } from '../src/services/api/worldEconomyStorage';
const calls = vi.hoisted(() => ({ simple: vi.fn(), quoted: vi.fn() }));
const transport = vi.hoisted(() => ({ readApi: vi.fn(), apiClient: { post: vi.fn() } }));
vi.mock('../src/services/httpClient', () => transport);
vi.mock('../src/services/api/simpleWorld', () => ({ command: calls.simple }));
vi.mock('../src/services/api/world', async original => ({ ...await original<typeof import('../src/services/api/world')>(), sendWorldCommand: calls.quoted }));
const scopes: ReturnType<typeof effectScope>[] = [];
function scope<T>(callback: () => T): T { const owner = effectScope(); scopes.push(owner); return owner.run(callback)!; }
beforeEach(() => {
  vi.clearAllMocks(); const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) });
});
afterEach(() => { scopes.splice(0).forEach(scope => scope.stop()); vi.unstubAllGlobals(); });
describe('new economy command recovery', () => {
  it('returns the confirmed profession result to the initiating control', async () => {
    const completed = vi.fn(), quote = { quote_id: 'a'.repeat(32), expected_revisions: {}, terms: {}, expires_at: 1000, server_time: 1 };
    calls.quoted.mockImplementationOnce((_path, body) => Promise.resolve({ request_key: body.request_key, changed_node_ids: [7] }));
    const runner = scope(() => useWorldCommand(ref(1), ref(11), completed));
    const result = await runner.submit('/professions/5/enroll', {}, quote);
    expect(result).toEqual(completed.mock.calls[0][0]);
    expect(result?.changed_node_ids).toEqual([7]);
    expect(runner.pending.value).toBeNull(); expect(runner.busy.value).toBe(false);
  });
  it.each([['economy/food', { code: 'world-cooked-carrot', health_revision: 1 }], ['economy/goals/claim', { code: 'day-1' }]])('restores %s with its original immutable key after a lost response', async (path, body) => {
    calls.simple.mockRejectedValueOnce(new Error('offline'));
    const first = scope(() => useSimpleWorldCommand(ref('11.mvp'), ref(1)));
    await first.submit(path, body);
    expect(first.pending.value?.path).toBe(path);
    const restored = scope(() => useSimpleWorldCommand(ref('11.mvp'), ref(1)));
    expect(restored.pending.value).toEqual(first.pending.value);
    calls.simple.mockResolvedValueOnce({ operation_id: 'a'.repeat(32) });
    await restored.retry();
    expect(calls.simple.mock.calls[1]).toEqual(calls.simple.mock.calls[0]);
    expect(restored.pending.value).toBeNull();
  });
  it('restores an accepted storage expansion without recalculating the price', async () => {
    const path = '/economy/storage/7/expand', quote = { quote_id: 'a'.repeat(32), expected_revisions: { 'storage:7': 1 }, terms: { price_cr: '90.0000' }, expires_at: 1000, server_time: 1 };
    expect(isWorldCommandPath(path)).toBe(true);
    expect(isWorldCommandPath('/economy/storage/0/expand')).toBe(false);
    calls.quoted.mockRejectedValueOnce(new Error('offline'));
    const first = scope(() => useWorldCommand(ref(1), ref(11), vi.fn()));
    await first.submit(path, { code: 'backpack-10' }, quote);
    const restored = scope(() => useWorldCommand(ref(1), ref(11), vi.fn()));
    expect(restored.pending.value).toEqual(first.pending.value);
    calls.quoted.mockImplementationOnce((_path, body) => Promise.resolve({ request_key: body.request_key, changed_storage_ids: [7] }));
    await restored.retry();
    expect(calls.quoted.mock.calls[1]).toEqual(calls.quoted.mock.calls[0]);
    expect(restored.pending.value).toBeNull();
  });
  it.each([null, 0, 1750])('restores a parent rate of %s with its original confirmation', async rate => {
    const path = '/nodes/7/finance-policy';
    const quote = { quote_id: 'a'.repeat(32), expected_revisions: {}, terms: {}, expires_at: 1000, server_time: 1 };
    calls.quoted.mockRejectedValueOnce(new Error('offline'));
    const first = scope(() => useWorldCommand(ref(1), ref(11), vi.fn()));
    await first.submit(path, { scope: 'children', rate_bps: rate }, quote);
    const restored = scope(() => useWorldCommand(ref(1), ref(11), vi.fn()));
    expect(restored.pending.value?.body.rate_bps).toBe(rate);
    expect(restored.pending.value).toEqual(first.pending.value);
  });
  it.each([undefined, 23])('recovers a one-click transfer to %s without a quote or a second debit', async destination => {
    const payload = { amount: '7.0000', purpose: 'Семена', ...(destination ? { destination_node_id: destination } : {}) };
    calls.quoted.mockRejectedValueOnce(new Error('offline'));
    const first = scope(() => useWorldCommand(ref(1), ref(11), vi.fn()));
    await first.submitTransfer(5, payload);
    const restored = scope(() => useWorldCommand(ref(1), ref(11), vi.fn()));
    expect(restored.pending.value?.path).toBe(destination === undefined ? '/nodes/5/invest' : '/nodes/5/budget-grant');
    expect(restored.pending.value?.body).toEqual({ ...payload, request_key: expect.any(String) });
    calls.quoted.mockImplementationOnce((_path, body) => Promise.resolve({ request_key: body.request_key, changed_node_ids: [5] }));
    await restored.retry();
    expect(calls.quoted.mock.calls[1]).toEqual(calls.quoted.mock.calls[0]);
    expect(restored.pending.value).toBeNull();
  });
  it('reads exact child totals only for an owner and rejects inconsistent amounts', async () => {
    const balances = { available: '0.0000', budget: '0.0000', reserved: '0.0000', treasury: '0.0000' };
    const data = {
      node_id: 5, currency: 'Cr', can_view_finances: true, balances, unified_budget: true, treasury_enabled: false, other_recipients: [],
      can_invest: true, can_grant: false, wallet_ready: true, collect_available: false, can_pay: false,
      treasury_catching_up: false, collection_rule: null, entries: { items: [], _meta: { totalCount: 0, pageCount: 0, perPage: 50, currentPage: 1 } },
    };
    transport.readApi.mockResolvedValueOnce({ data });
    await expect(loadNodeEconomy(5, 1, true)).rejects.toThrow();
    const leaf = { id: 8, can_receive: false, name: 'Шахта', budget: '0.0001', available: '0.0000', children: [] };
    const tree = { id: 5, can_receive: false, name: 'Город', ...balances, children: [
      { id: 7, can_receive: false, name: 'Стоянка', budget: '2.0000', available: '1.0000', children: [leaf] },
    ] };
    transport.readApi.mockResolvedValueOnce({ data: { ...data, budget_tree: tree } });
    expect((await loadNodeEconomy(5, 1, true)).children).toMatchObject({ budget: '2.0001', available: '1.0000', first: '1.0000', firstTwo: '1.0000' });
    transport.readApi.mockResolvedValueOnce({ data: { ...data, budget_tree: { ...tree, children: [...tree.children, leaf] } } });
    await expect(loadNodeEconomy(5, 1, true)).rejects.toThrow();
    transport.readApi.mockResolvedValueOnce({ data: { ...data, can_view_finances: false, balances: null, budget_tree: null } });
    expect((await loadNodeEconomy(5, 1, true)).children).toBeNull();
    transport.readApi.mockResolvedValueOnce({ data: { ...data, budget_tree: tree, can_view_finances: false, balances: null } });
    await expect(loadNodeEconomy(5, 1, true)).rejects.toThrow();
    const external = { id: 9, name: 'Дом' };
    const withTargets = { ...data, balances: { ...balances, budget: '1.0000', available: '1.0000' }, can_grant: true };
    const branch = { ...tree, ...withTargets.balances };
    transport.readApi.mockResolvedValueOnce({ data: { ...withTargets, budget_tree: branch, other_recipients: [external] } });
    const parsed = await loadNodeEconomy(5, 1, true);
    expect(parsed.others).toEqual([external]);
    expect(parsed.branch?.totals.has(9)).toBe(false);
    for (const targets of [[external, external], [{ ...external, id: 5 }], [{ ...external, id: 8 }]]) {
      transport.readApi.mockResolvedValueOnce({ data: { ...withTargets, budget_tree: branch, other_recipients: targets } });
      await expect(loadNodeEconomy(5, 1, true)).rejects.toThrow();
    }
  });
  it('checks the selected level and parent before asking the player to confirm', async () => {
    const terms = { node_id: 5, level: 2, count: 1, currency: 'Cr', amount: '0.0001', destination_id: 8, plan_hash: 'b'.repeat(64) };
    const data = { quote_id: 'a'.repeat(32), expected_revisions: { 'node:5': 2, 'account:8': 4 }, terms, expires_at: 300, server_time: 1 };
    transport.apiClient.post.mockResolvedValue({ data });
    expect((await previewBudgetCollection(5, 2)).amount).toBe('0.0001');
    expect(transport.apiClient.post).toHaveBeenCalledWith(expect.stringMatching(/nodes\/5\/budget-collect-preview$/), { level: 2 });
    await expect(previewBudgetCollection(5, 'all')).rejects.toThrow();
    await expect(previewBudgetCollection(6, 2)).rejects.toThrow();
  });
  it.each([2, 'first_two', 'all'])('reuses the exact child budget collection for level %s after a network error', async level => {
    const path = '/nodes/5/budget-collect';
    const quote = { quote_id: 'a'.repeat(32), expected_revisions: { 'node:5': 2 }, terms: {}, expires_at: 1000, server_time: 1 };
    calls.quoted.mockRejectedValueOnce(new Error('offline'));
    const first = scope(() => useWorldCommand(ref(1), ref(11), vi.fn()));
    await first.submit(path, { level }, quote);
    const restored = scope(() => useWorldCommand(ref(1), ref(11), vi.fn()));
    expect(restored.pending.value?.body.level).toBe(level);
    calls.quoted.mockImplementationOnce((_path, body) => Promise.resolve({ request_key: body.request_key, changed_node_ids: [5, 7] }));
    await restored.retry();
    expect(calls.quoted.mock.calls[1]).toEqual(calls.quoted.mock.calls[0]);
    expect(restored.pending.value).toBeNull();
  });
  it('refuses a stale or unrelated collection quote before confirmation', async () => {
    const data = { quote_id: 'a'.repeat(32), expected_revisions: { 'node:5': 2, 'account:8': 4 }, expires_at: 300, server_time: 1,
      terms: { node_id: 5, level: 'all', amount: '8.0001', count: 4, currency: 'Cr', destination_id: 8, plan_hash: 'b'.repeat(64) } };
    for (const change of [{ server_time: 300 }, { expected_revisions: { 'node:4': 2, 'account:8': 4 } },
      { terms: { ...data.terms, destination_id: 9 } }, { terms: { ...data.terms, plan_hash: 'bad' } }]) {
      transport.apiClient.post.mockResolvedValueOnce({ data: { ...data, ...change } });
      await expect(previewBudgetCollection(5, 'all')).rejects.toThrow();
    }
    transport.apiClient.post.mockResolvedValueOnce({ data });
    expect(await previewBudgetCollection(5, 'all')).toMatchObject({ amount: '8.0001', count: 4, input: { level: 'all' } });
  });
  it('keeps an uncertain collection pending and accepts a matching replay without recalculation', async () => {
    const { sendWorldCommand } = await vi.importActual<typeof import('../src/services/api/world')>('../src/services/api/world');
    const completed = vi.fn(), path = '/nodes/5/budget-collect';
    const quote = { quote_id: 'a'.repeat(32), expected_revisions: { 'node:5': 2 }, terms: {}, expires_at: 1000, server_time: 1 };
    const receipt = { operation_id: 'c'.repeat(32), contract_version: 1, server_time: 2, amount: '8.0001', currency: 'Cr',
      count: 2, changed_node_ids: [5, 6, 9] };
    const run = scope(() => useWorldCommand(ref(1), ref(11), completed));
    const respond = (change: object) => {
      calls.quoted.mockImplementationOnce(sendWorldCommand);
      transport.apiClient.post.mockImplementationOnce((_url, body) => Promise.resolve({ data: { ...receipt, request_key: body.request_key, ...change } }));
    };
    respond({ changed_node_ids: [7, 6, 9] });
    await run.submit(path, { level: 'first_two' }, quote);
    const first = transport.apiClient.post.mock.calls[0];
    for (const change of [{ changed_node_ids: [5, 6, 6] }, { count: 3 }, { amount: '0.0000' }]) {
      expect(run.pending.value).not.toBeNull();
      respond(change);
      await run.retry();
    }
    expect(completed).not.toHaveBeenCalled();
    respond({});
    await run.retry();
    expect(completed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(receipt), path);
    expect(transport.apiClient.post.mock.calls).toEqual(Array(5).fill(first));
    expect(run.pending.value).toBeNull();
  });
  it('validates the purchased capacity increase before offering a package', () => {
    const value = { storage_id: 1, capacity: 20, writable: true, options: [{ code: 'backpack-10', slots: 10, capacity_after: 30, price_cr: '90.0000' }] };
    expect(parseEconomyStorage(value).options[0]).toEqual({ code: 'backpack-10', slots: 10, after: 30, price: '90.0000' });
    expect(() => parseEconomyStorage({ ...value, options: [{ ...value.options[0], capacity_after: 29 }] })).toThrow();
  });
});

describe('independent recovery in the atlas', () => {
  const quote = { quote_id: 'b'.repeat(32), expected_revisions: { 'storage:9': 1 }, terms: {}, expires_at: 10, server_time: 1 };
  const transfer = { mode: 'stack', inventory_id: 22, source_storage_id: 9, destination_storage_id: 7 };
  const open = (group: 'budget' | 'actions', owner = 11) =>
    scope(() => useWorldCommand(ref(1), ref(owner), vi.fn(), group));
  const receipt = () => calls.quoted.mockImplementationOnce((_path, body) =>
    Promise.resolve({ request_key: body.request_key, changed_node_ids: [] }));

  it.each([true, false])('restores both snapshots and clears only its own receipt, budget first = %s', async first => {
    const pay = open('budget'), move = open('actions');
    const tasks = [
      () => pay.submitTransfer(5, { amount: '1.0000', purpose: 'Взнос' }),
      () => move.submit('/storage/transfer', transfer, quote),
    ];
    calls.quoted.mockRejectedValueOnce(new Error('lost')).mockRejectedValueOnce(new Error('lost'));
    for (const task of first ? tasks : tasks.reverse()) await task();
    const original = pay.pending.value;
    expect(original?.path).toBe('/nodes/5/invest');
    expect(move.pending.value?.path).toBe('/storage/transfer');
    const other = open('budget', 12);
    expect(other.pending.value).toBeNull();
    const restored = open('budget'), storage = open('actions');
    expect(restored.pending.value).toEqual(original);
    expect(storage.pending.value).toEqual(move.pending.value);
    expect(calls.quoted).toHaveBeenCalledTimes(2);
    receipt();
    await storage.retry();
    expect(open('actions').pending.value).toBeNull();
    expect(open('budget').pending.value).toEqual(original);
    calls.quoted.mockRejectedValueOnce({ isAxiosError: true, response: { status: 403 } });
    await restored.retry();
    expect(open('budget').pending.value).toEqual(original);
    await restored.submitTransfer(5, { amount: '2.0000', purpose: 'Взнос' });
    expect(calls.quoted).toHaveBeenCalledTimes(4);
    receipt();
    await open('budget').retry();
    expect(calls.quoted.mock.calls[4]).toEqual(calls.quoted.mock.calls[first ? 0 : 1]);
    expect(open('budget').pending.value).toBeNull();
    expect(open('actions').pending.value).toBeNull();
  });

  it('recognizes a pre-upgrade payment, including in a different already open view', async () => {
    const mounted = open('budget');
    const old = { path: '/nodes/4/invest', body: { amount: '5.0000', purpose: 'Казна', request_key: 'p'.repeat(32) } };
    sessionStorage.setItem('ablaki.world.pending.11', JSON.stringify(old));
    await mounted.submitTransfer(4, { amount: '6.0000', purpose: 'Казна' });
    expect(calls.quoted).not.toHaveBeenCalled();
    expect(mounted.pending.value).toEqual(old);
    expect(open('actions').pending.value).toBeNull();
    receipt();
    await open('actions').submit('/storage/transfer', transfer, quote);
    expect(calls.quoted).toHaveBeenCalledOnce();
    expect(open('budget').pending.value).toEqual(old);
  });
});
