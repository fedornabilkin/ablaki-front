import { effectScope, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useSimpleWorldCommand } from '../src/hooks/useSimpleWorldCommand';
import { apiClient } from '../src/services/httpClient';

const mine = {
  node_id: 7, ready: true, working: true, workers: 1, produced_quantity: 0, pending_quantity: 0,
  seconds_per_unit: 60, server_time: 300, live_work: [], changed_node_ids: [],
};
const employment = { enabled: true, places: 1, reward_cr: '2.0000', storage_id: 8 };
const build = { id: 5, node_id: 7, owner_user_id: 8, status: 'building', worked_seconds: 10, required_seconds: 120, labor_budget: '2' };
const work = { id: 9, build_id: 5, user_id: 4, started_at: 20, last_seen_at: 30, seconds: 10, paid_amount: '0' };
const project = { build, work, changed_node_ids: [7] };
const cases = [
  { path: 'objects/7/mining/start', body: { action_code: 'mine-stone', output_storage_id: 8 }, ok: mine, wrong: { node_id: 8 }, broken: { workers: '1' } },
  { path: 'objects/7/mining/stop', body: {}, ok: { ...mine, working: false, workers: 0 }, wrong: { node_id: 8 }, broken: { working: true } },
  { path: 'objects/7/mining/settings', body: { enabled: true, places: 1, reward_cr: '2' }, ok: { employment, changed_node_ids: [7] },
    wrong: { changed_node_ids: [8] }, broken: { employment: { ...employment, reward_cr: 'NaN' } } },
  { path: 'builds/5/start', body: {}, ok: project, wrong: { build: { ...build, id: 6 } }, broken: { work: { ...work, build_id: 6 } } },
  { path: 'builds/5/stop', body: {}, ok: { ...project, work: { ...work, ended_at: 30 } }, wrong: { changed_node_ids: [5] }, broken: { work } },
];

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each(cases)('keeps the original $path across lost, mismatched and malformed replies', async ({ path, body, ok, wrong, broken }) => {
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  const result = { ...ok, operation_id: 'a'.repeat(32) };
  const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce(new Error('lost reply'))
    .mockResolvedValueOnce({ data: { ...result, ...wrong } })
    .mockResolvedValueOnce({ data: { ...result, ...broken } })
    .mockResolvedValueOnce({ data: result });
  const open = () => useSimpleWorldCommand(ref('4.7.work'), ref(1));
  const first = effectScope(), second = effectScope();
  try {
    const runner = first.run(open)!;
    await runner.submit(path, body);
    const key = runner.pending.value?.key;
    expect(key).toMatch(/^[a-f0-9]{32}$/);
    expect(await runner.retry()).toBeUndefined();
    first.stop();
    const restored = second.run(open)!;
    expect(restored.pending.value).toEqual({ path, body, key });
    expect(await restored.retry()).toBeUndefined();
    expect(restored.error.value).toBeTruthy();
    expect(await restored.submit(path)).toBeUndefined();
    expect(await restored.retry()).toEqual(result);
    expect(restored.pending.value).toBeNull();
    expect(values.size).toBe(0);
    expect(post).toHaveBeenCalledTimes(4);
    for (const call of post.mock.calls) expect(call).toEqual([expect.stringContaining(path), body, { headers: { 'Idempotency-Key': key } }]);
  } finally { first.stop(); second.stop(); }
});

it.each(cases)('clears $path on definitive rejection and accepts a legacy reply', async ({ path, body, ok }) => {
  const { changed_node_ids, ...legacy } = ok;
  const post = vi.spyOn(apiClient, 'post')
    .mockRejectedValueOnce({ isAxiosError: true, response: { status: 409, data: { code: 'REQUEST_KEY_REUSED' } } })
    .mockResolvedValueOnce({ data: legacy });
  const scope = effectScope();
  try {
    const runner = scope.run(() => useSimpleWorldCommand(ref('4.7.work'), ref(1)))!;
    expect(await runner.submit(path, body)).toBeUndefined();
    expect(runner.pending.value).toBeNull();
    expect(await runner.submit(path, body)).toEqual(legacy);
    expect(post.mock.calls[0][2]?.headers).not.toEqual(post.mock.calls[1][2]?.headers);
  } finally { scope.stop(); }
});
