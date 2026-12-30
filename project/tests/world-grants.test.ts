import { effectScope, ref } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useWorldCommand } from '../src/hooks/useWorldCommand';
import { previewBudgetGrant } from '../src/services/api/worldEconomy';

const post = vi.hoisted(() => vi.fn());
vi.mock('../src/services/httpClient', () => ({ apiClient: { post }, readApi: vi.fn() }));
const terms = {
  source_node_id: 4, destination_node_id: 29, source_budget_id: 5, destination_budget_id: 51, parent_history_id: 53,
  amount: '1.0001', source_after: '8.9999', destination_after: '4.0001', source_available_after: '6.9999',
  purpose: 'На развитие', currency: 'Cr',
};
const quote = { quote_id: 'a'.repeat(32), expires_at: 300, server_time: 1, terms,
  expected_revisions: { 'node:4': 26, 'node:29': 4, 'account:5': 10, 'account:51': 3 } };
const path = '/nodes/4/budget-grant';
const input = { destination_node_id: 29, amount: terms.amount, purpose: terms.purpose };
const receipt = { contract_version: 1, operation_id: 'b'.repeat(32), server_time: 2, amount: terms.amount, currency: 'Cr',
  changed_node_ids: [4, 29], grant_id: 1, transfer_id: 18, source_available_after: '6.9999', destination_budget_after: '4.0001' };
const sessions: ReturnType<typeof effectScope>[] = [];
const storage = new Map<string, string>();
function open(completed = vi.fn()) {
  const session = effectScope();
  sessions.push(session);
  return session.run(() => useWorldCommand(ref(1), ref(11), completed))!;
}
beforeEach(() => {
  post.mockReset();
  storage.clear();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) });
});
afterEach(() => { sessions.splice(0).forEach(session => session.stop()); vi.unstubAllGlobals(); });

it('binds a fractional quote to both nodes, accounts, reserves and server lifetime', async () => {
  const preview = () => previewBudgetGrant(4, 29, '1.0001', ' На развитие ');
  post.mockResolvedValueOnce({ data: quote });
  expect(await preview()).toEqual({ input, quote, sourceAvailableAfter: '6.9999', destinationBudgetAfter: '4.0001' });
  for (const change of [{ server_time: 300 }, { expected_revisions: { 'node:4': 26 } },
    ...[{ destination_budget_id: 5 }, { source_budget_id: 6 }, { currency: 'RUB' }, { source_available_after: '9.0000' },
      { destination_after: '1.0000' }].map(diff => ({ terms: { ...terms, ...diff } }))]) {
    post.mockResolvedValueOnce({ data: { ...quote, ...change } });
    await expect(preview()).rejects.toThrow();
  }
});

it('replays the exact quoted transfer after a reload and keeps a mismatched receipt pending', async () => {
  post.mockRejectedValueOnce(new Error('offline'));
  await open().submit(path, input, quote);
  const first = post.mock.calls[0];
  const completed = vi.fn(), restored = open(completed);
  const data = { ...receipt, request_key: first[1].request_key };
  expect(restored.pending.value?.body).toEqual({ ...input, request_key: data.request_key, quote_id: quote.quote_id,
    expected_revisions: quote.expected_revisions });
  for (const change of [{ changed_node_ids: [29, 4] }, { changed_node_ids: [4, 30, 29] }, { amount: '1.0000' },
    { destination_budget_after: '0.9999' }, { grant_id: 0 }, { transfer_id: null }]) {
    post.mockResolvedValueOnce({ data: { ...data, ...change } });
    await restored.retry();
    expect(restored.pending.value).not.toBeNull();
    expect(completed).not.toHaveBeenCalled();
  }
  post.mockResolvedValueOnce({ data });
  await restored.retry();
  expect(completed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(data), path);
  expect(post.mock.calls.every(call => JSON.stringify(call) === JSON.stringify(first))).toBe(true);
  expect(storage.size).toBe(0);
});

it('never changes an expired confirmation into a direct transfer', async () => {
  const run = open();
  post.mockRejectedValueOnce({ isAxiosError: true, response: { status: 409, data: { code: 'QUOTE_EXPIRED' } } });
  await run.submit(path, input, quote);
  await run.retry();
  expect(post).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(path), expect.objectContaining({ quote_id: quote.quote_id }));
  expect(run.pending.value).toBeNull();
});

it('keeps the direct path free of quote fields and rejects a different recipient after reload', async () => {
  const direct = { ...input, amount: '2.0000' };
  post.mockRejectedValueOnce(new Error('offline'));
  await open().submitTransfer(4, direct);
  const [url, body] = post.mock.calls[0];
  expect(url.endsWith(path)).toBe(true);
  expect(body).toEqual({ ...direct, request_key: expect.any(String) });
  const run = open(), data = { ...receipt, amount: direct.amount, request_key: body.request_key, changed_node_ids: [4, 29, 31] };
  post.mockResolvedValueOnce({ data: { ...data, changed_node_ids: [4, 31] } }).mockResolvedValueOnce({ data });
  await run.retry();
  expect(run.pending.value).not.toBeNull();
  await run.retry();
  expect(run.pending.value).toBeNull();
  expect(post.mock.calls).toEqual(Array(3).fill([url, body]));
});
