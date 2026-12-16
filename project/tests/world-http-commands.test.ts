import { effectScope, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useSimpleWorldCommand } from '../src/hooks/useSimpleWorldCommand';
import { useWorldPresence } from '../src/hooks/useWorldPresence';
import { apiClient } from '../src/services/httpClient';
import { visitNode } from '../src/services/api/worldPresence';

vi.mock('../src/services/worldSocket', () => ({ subscribeSocket: () => () => {} }));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const lost = { isAxiosError: true, code: 'ERR_NETWORK' };
const receipt = {
  operation_id: 'a'.repeat(32), changed_node_ids: [8],
  current: { node_id: 8, revision: 2, node_name: 'Стоянка' },
};

it('replays a lost departure once with the original target, revision, request key and cancellation signal', async () => {
  const { signal } = new AbortController();
  const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce(lost).mockResolvedValueOnce({ data: receipt });
  expect(await visitNode(8, 1, false, signal)).toEqual(receipt.current);
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.calls[0]).toEqual([expect.stringContaining('/nodes/8/presence'),
    { revision: 1, heartbeat: false, request_key: expect.stringMatching(/^[a-f0-9]{32}$/) }, { signal }]);
  expect(post.mock.calls[1]).toEqual(post.mock.calls[0]);
});

it('stops after the second timeout and never repeats a heartbeat, cancellation or rejected command', async () => {
  const timeout = { isAxiosError: true, code: 'ECONNABORTED' };
  const post = vi.spyOn(apiClient, 'post').mockRejectedValue(timeout);
  await expect(visitNode(8, 1, false)).rejects.toBe(timeout);
  expect(post).toHaveBeenCalledTimes(2);
  post.mockClear();
  await expect(visitNode(8, 1, true)).rejects.toBe(timeout);
  const controller = new AbortController();
  post.mockImplementationOnce(async () => { controller.abort(); throw lost; });
  await expect(visitNode(8, 1, false, controller.signal)).rejects.toBe(lost);
  const stale = { isAxiosError: true, response: { status: 409, data: { code: 'PRESENCE_CHANGED' } } };
  post.mockRejectedValueOnce(stale);
  await expect(visitNode(8, 1, false)).rejects.toBe(stale);
  expect(post).toHaveBeenCalledTimes(3);
});

it('refreshes the position after replay and restores the arrival on reload without another departure', async () => {
  vi.stubGlobal('document', { visibilityState: 'visible' });
  const point = { world_id: 1, x_mm: 100, y_mm: 200 };
  const route = { enabled: true, server_time: 100, items: [],
    destination: { node_id: 8, position: point, distance_mm: 200, duration_seconds: 1, speed_mm_s: 1500 } };
  const journey = { from: point, to: point, started_at: 100, arrives_at: 101, target_node_id: 8 };
  const walking = { ...receipt, current: { node_id: null, revision: 2, position: point, speed_mm_s: 1500, journey } };
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: { ...route, current: { node_id: 7, revision: 1 } } })
    .mockResolvedValue({ data: { ...route, server_time: 102, current: receipt.current } });
  const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce(lost)
    .mockResolvedValueOnce({ data: walking }).mockResolvedValue({ data: receipt });
  for (const firstOpen of [true, false]) {
    const scope = effectScope();
    try {
      const state = scope.run(() => useWorldPresence(ref(8), ref(1)))!;
      await vi.waitFor(() => expect(state.destination.value?.node_id).toBe(8));
      if (firstOpen) await state.go();
      expect(state.current.value).toEqual(receipt.current);
      expect(state.error.value).toBe('');
    } finally { scope.stop(); }
  }
  const departures = post.mock.calls.filter(([, body]) => !(body as { heartbeat: boolean }).heartbeat);
  expect(departures).toHaveLength(2);
  expect(departures[0]).toEqual(departures[1]);
});

it.each([
  { changed_node_ids: [7] }, { changed_node_ids: [8, '7'] }, { operation_id: '' },
  { current: { node_id: 7, revision: 2 } }, { current: { node_id: 8, revision: 4 } },
])('rejects a mismatched movement receipt without sending a second command (%j)', async mismatch => {
  const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { ...receipt, ...mismatch } });
  await expect(visitNode(8, 1, false)).rejects.toThrow();
  expect(post).toHaveBeenCalledTimes(1);
});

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
