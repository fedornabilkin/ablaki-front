import { effectScope, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useSimpleWorldCommand } from '../src/hooks/useSimpleWorldCommand';
import { apiClient } from '../src/services/httpClient';
import { visitNode } from '../src/services/api/worldPresence';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const pulsePath = 'objects/7/mining/heartbeat';
const pulse = {
  node_id: 7, ready: true, working: false, workers: 0, produced_quantity: 2, pending_quantity: 0,
  seconds_per_unit: 60, worked_seconds: 121, server_time: 300, live_work: [],
  operation_id: 'a'.repeat(32), changed_node_ids: [],
};

it('keeps the original mining key until a valid receipt arrives, including across reload', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce(new Error('lost reply'))
    .mockResolvedValueOnce({ data: { ...pulse, node_id: 8 } })
    .mockResolvedValueOnce({ data: { ...pulse, pending_quantity: '0' } })
    .mockResolvedValueOnce({ data: pulse });
  const open = () => useSimpleWorldCommand(ref('9.7.mining'), ref(1));
  const first = effectScope(), second = effectScope();
  try {
    const runner = first.run(open)!;
    await runner.submit(pulsePath, {});
    const key = runner.pending.value?.key;
    expect(key).toMatch(/^[a-f0-9]{32}$/);
    expect(await runner.retry()).toBeUndefined();
    expect(runner.pending.value?.key).toBe(key);
    first.stop();
    const restored = second.run(open)!;
    expect(restored.pending.value).toEqual({ path: pulsePath, body: {}, key });
    expect(await restored.retry()).toBeUndefined();
    expect(restored.error.value).toBeTruthy();
    expect(await restored.submit(pulsePath)).toBeUndefined();
    expect(await restored.retry()).toEqual(pulse);
    expect(restored.pending.value).toBeNull();
    expect(values.size).toBe(0);
    expect(post).toHaveBeenCalledTimes(4);
    for (const call of post.mock.calls) expect(call).toEqual([expect.stringContaining(pulsePath), {}, { headers: { 'Idempotency-Key': key } }]);
  } finally { first.stop(); second.stop(); }
});

it('discards a definitively rejected mining key and accepts the legacy mining state', async () => {
  const { operation_id, changed_node_ids, ...legacy } = pulse;
  const post = vi.spyOn(apiClient, 'post')
    .mockRejectedValueOnce({ isAxiosError: true, response: { status: 409, data: { code: 'REQUEST_KEY_REUSED' } } })
    .mockResolvedValueOnce({ data: legacy });
  const scope = effectScope();
  try {
    const runner = scope.run(() => useSimpleWorldCommand(ref('9.7.mining'), ref(1)))!;
    expect(await runner.submit(pulsePath)).toBeUndefined();
    expect(runner.pending.value).toBeNull();
    expect(await runner.submit(pulsePath)).toEqual(legacy);
    expect(post.mock.calls[0][2]?.headers).not.toEqual(post.mock.calls[1][2]?.headers);
  } finally { scope.stop(); }
});

it('sends gathering and travel commands over HTTP without secure-context APIs and reuses a pending gather key', async () => {
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
  const post = vi.spyOn(apiClient, 'post');
  const scope = effectScope();
  try {
    const runner = scope.run(() => useSimpleWorldCommand(ref('7.gather'), ref(1)))!;
    post.mockRejectedValueOnce(new Error('lost response'));
    await runner.submit('objects/7/gather');
    expect(runner.error.value).toBeTruthy();
    const key = runner.pending.value?.key;
    expect(key).toMatch(/^[a-f0-9]{32}$/);
    post.mockResolvedValueOnce({ data: { gathered_items: [{ name: 'Вода', quantity: 1 }] } });
    expect(await runner.retry()).toHaveProperty('gathered_items');
    expect(post.mock.calls[0]).toEqual(post.mock.calls[1]);
    expect(post.mock.calls[0][2]?.headers).toHaveProperty('Idempotency-Key', key);
    post.mockResolvedValueOnce({ data: { current: { node_id: 8, revision: 2 } } });
    expect(await visitNode(8, 1, false)).toMatchObject({ node_id: 8, revision: 2 });
    const travel = post.mock.calls[2][1] as {request_key: string};
    expect(travel).toMatchObject({ request_key: expect.stringMatching(/^[a-f0-9]{32}$/), revision: 1, heartbeat: false });
    expect(travel.request_key).not.toBe(key);
  } finally { scope.stop(); }
});
