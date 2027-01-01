import { effectScope, nextTick, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWorldPresence } from '../src/hooks/useWorldPresence';

const calls = vi.hoisted(() => ({ load: vi.fn(), visit: vi.fn() }));
vi.mock('../src/services/api/worldPresence', () => ({ loadPresence: calls.load, visitNode: calls.visit }));
const scopes: ReturnType<typeof effectScope>[] = [];
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await nextTick(); };
const state = (node: number | null, revision = 1) => ({ enabled: true, current: { node_id: node, revision }, counts: node ? { [node]: 1 } : {} });
function setup(options: NonNullable<Parameters<typeof useWorldPresence>[2]> = {}) {
  const scope = effectScope(); scopes.push(scope); const node = ref<number | null>(83), session = ref(1);
  return { node, session, result: scope.run(() => useWorldPresence(node, session, options))! };
}
beforeEach(() => { vi.resetAllMocks(); vi.useFakeTimers(); vi.stubGlobal('document', { visibilityState: 'visible' }); });
afterEach(() => { scopes.splice(0).forEach(s => s.stop()); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('character presence lifecycle', () => {
  it('only departs on an explicit Atlas tap and never repeats it on a double tap or arrival', async () => {
    const preview = { ...state(11, 8), destination: { node_id: 83, duration_seconds: 7 } };
    calls.load.mockResolvedValueOnce(preview).mockResolvedValue({ ...state(83, 9), destination: { node_id: 83 } });
    calls.visit.mockResolvedValue({ node_id: 83, revision: 9 });
    const { result } = setup({ explicitOnly: true });
    await flush();
    expect(calls.visit).not.toHaveBeenCalled();
    await Promise.all([result.go(), result.go()]);
    await result.go();
    expect(calls.visit).toHaveBeenCalledExactlyOnceWith(83, 8, false, expect.any(AbortSignal));
  });

  it('never submits a stale destination, a blocked exit or a legacy preview from the Atlas', async () => {
    calls.load.mockResolvedValueOnce({ ...state(11), destination: { node_id: 82 } })
      .mockResolvedValueOnce({ ...state(11), destination: { node_id: 84, blocked: 'WALK_UNEXPLORED' } })
      .mockResolvedValueOnce(state(11));
    const { node, result } = setup({ explicitOnly: true });
    for (const id of [83,84,85]) {
      node.value = id;
      await flush();
      await result.go();
    }
    expect(calls.visit).not.toHaveBeenCalled();
  });

  it('reads fixed-point server coordinates and speed in display metres', async () => {
    const { parsePresence } = await vi.importActual<typeof import('../src/services/api/worldPresence')>('../src/services/api/worldPresence');
    const from = { world_id: 7, x_mm: -3000, y_mm: 1000 }, to = { world_id: 7, x_mm: 5000, y_mm: 1000 };
    const data = { enabled: true, server_time: 102, items: [], current: { node_id: null, revision: 3, speed_mm_s: 1500,
      position: { ...from, x_mm: -333 }, journey: { target_node_id: 83, target_node_name: 'Стоянка бота', from, to, started_at: 100, arrives_at: 106 } },
      destination: { node_id: 83, position: to, distance_mm: 5333, speed_mm_s: 1500, duration_seconds: 4 } };
    const parsed = parsePresence(data);
    expect(parsed.current.journey?.target_node_name).toBe('Стоянка бота');
    expect(parsePresence({ ...data, current: { node_id: 83, node_name: 'Стоянка бота', revision: 4 } }).current.node_name).toBe('Стоянка бота');
    expect(parsed.current.position).toEqual({ world_id: 7, x: -0.333, y: 1 });
    expect(parsed.current.speed_m_s).toBe(1.5);
    expect(parsed.destination?.distance_m).toBe(5.333);
    const gated = parsePresence({ ...data, destination: { ...data.destination, blocked: 'WALK_UNEXPLORED', passage_blocked: true, via: { node_id: 7 } } });
    expect(gated.destination?.passage_blocked).toBe(true);
    expect(gated.destination?.via).toBeUndefined();
    expect(parsePresence({ ...data, destination: { ...data.destination, blocked: 'WALK_UNEXPLORED' } }).destination?.blocked).toBe('WALK_UNEXPLORED');
    expect(() => parsePresence({ ...data, current: { ...data.current, position: { ...from, world_id: 8 } } })).toThrow();
  });
  it('previews a timed destination on navigation and starts walking only on request', async () => {
    const from = { world_id: 1, x: -9, y: 0 }, to = { world_id: 1, x: 6, y: 0 };
    const destination = { node_id: 83, position: to, distance_m: 15, duration_seconds: 10, speed_m_s: 1.5 };
    const standing = { ...state(58, 3), destination, serverTime: 100 };
    const walking = { ...standing, current: { node_id: null, revision: 4, position: from, speed_m_s: 1.5,
      journey: { target_node_id: 83, started_at: 100, arrives_at: 110, from, to } } };
    calls.load.mockResolvedValue(standing);
    const { result } = setup(); await flush();
    expect(result.destination.value).toEqual(destination); expect(calls.visit).not.toHaveBeenCalled();
    calls.load.mockResolvedValue(walking); calls.visit.mockResolvedValue(walking.current);
    await result.go(); await flush();
    expect(calls.visit.mock.calls.map(args => args.slice(0, 3))).toEqual([[83, 3, false], [83, 4, true]]);
    expect(result.current.value?.journey?.arrives_at).toBe(110);
    calls.load.mockResolvedValue({ ...standing, ...state(83, 4), serverTime: 110 });
    await vi.advanceTimersByTimeAsync(10000);
    expect(result.current.value?.node_id).toBe(83);
    expect(calls.visit.mock.calls.filter(args => !args[2])).toHaveLength(1);
  });
  it('offers to pause active work and only retries departure after confirmation', async () => {
    const point = { world_id: 1, x: 0, y: 0 };
    const standing = { ...state(8, 3), serverTime: 100, destination: {
      node_id: 83, position: point, distance_m: 15, duration_seconds: 10, speed_m_s: 1.5,
    } };
    calls.load.mockResolvedValue(standing);
    calls.visit.mockRejectedValueOnce({ isAxiosError: true, response: { data: { code: 'WORK_IN_PROGRESS' } } })
      .mockResolvedValue({ node_id: 83, revision: 4 });
    const onWorkBlocked = vi.fn(async (_resume: () => Promise<void>) => true);
    const { result, node } = setup({ onWorkBlocked });
    await flush(); await result.go();
    expect(calls.visit).toHaveBeenCalledTimes(1);
    expect(result.error.value).toBe('');
    const [resume] = onWorkBlocked.mock.calls[0];
    await resume();
    expect(calls.visit.mock.calls[1].slice(0, 3)).toEqual([83, 3, false]);
    node.value = 84; await flush();
    await resume();
    expect(calls.visit).toHaveBeenCalledTimes(2);
  });
  it('restores a journey after reload and can redirect to a different object', async () => {
    const point = { world_id: 1, x: 5, y: 20 };
    const walking = { ...state(null, 4), current: { node_id: null, revision: 4, position: point, speed_m_s: 1.5,
      journey: { target_node_id: 90, started_at: 100, arrives_at: 120, from: point, to: { ...point, x: 35 } } },
      destination: { node_id: 83, position: { ...point, y: 30 }, distance_m: 10, duration_seconds: 7, speed_m_s: 1.5 }, serverTime: 105 };
    calls.load.mockResolvedValue(walking);
    const { result } = setup(); await flush();
    expect(result.current.value?.journey?.target_node_id).toBe(90); expect(calls.visit).not.toHaveBeenCalled();
    calls.visit.mockResolvedValue({ ...walking.current, revision: 5 });
    await result.go();
    expect(calls.visit.mock.calls[0].slice(0, 3)).toEqual([83, 4, false]);
    expect(result.current.value?.revision).toBe(5);
  });
  it('holds only the pin during a level change and discards it on a new session or a denied read', async () => {
    const old = Promise.withResolvers<unknown>(), fresh = Promise.withResolvers<unknown>();
    calls.load.mockResolvedValueOnce(state(7, 3)).mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const { node, session, result } = setup({ readOnly: true });
    await flush();
    node.value = 62; await flush();
    expect(result.pendingPin.value?.node_id).toBe(7);
    expect(result.current.value).toBeNull();
    expect(result.counts.value).toEqual({});
    node.value = 63; await flush();
    fresh.resolve(state(14, 5)); await flush();
    old.resolve(state(7, 3)); await flush();
    expect(result.current.value?.node_id).toBe(14);
    expect(result.pendingPin.value).toBeNull();
    calls.load.mockRejectedValueOnce({ isAxiosError: true, response: { status: 403 } });
    node.value = 64; await flush();
    expect(result.pendingPin.value).toBeNull();
    expect(result.current.value).toBeNull();
    calls.load.mockResolvedValueOnce(state(10, 6)).mockReturnValueOnce(new Promise(() => {}));
    node.value = 65; await flush();
    expect(result.current.value?.node_id).toBe(10);
    session.value++; await flush();
    expect(result.pendingPin.value).toBeNull();
    expect(result.current.value).toBeNull();
    expect(calls.visit).not.toHaveBeenCalled();
  });

  it('only reads in the atlas even at the current object, on arrival and with a legacy API', async () => {
    const journey = { ...state(null, 2), current: { node_id: null, revision: 2, journey: { target_node_id: 83, arrives_at: 21 } }, serverTime: 20 };
    calls.load.mockResolvedValueOnce(state(56)).mockResolvedValueOnce(journey)
      .mockResolvedValue({ ...state(83, 3), destination: { node_id: 83 } });
    const { result, node } = setup({ readOnly: true });
    await flush();
    expect(result.current.value?.node_id).toBe(56);
    node.value = 84;
    await flush();
    expect(result.current.value?.journey?.target_node_id).toBe(83);
    await vi.advanceTimersByTimeAsync(1000);
    expect(result.current.value?.node_id).toBe(83);
    await result.go();
    node.value = 83;
    await flush();
    await vi.advanceTimersByTimeAsync(30000);
    expect(calls.visit).not.toHaveBeenCalled();
  });

  it('keeps presence while crafting or storing at the current location without moving', async () => {
    calls.load.mockResolvedValue(state(83, 3)); calls.visit.mockResolvedValue({ node_id: 83, revision: 3 });
    setup({ enter: false }); await flush();
    expect(calls.visit.mock.calls[0].slice(0, 3)).toEqual([83, 3, true]);
    await vi.advanceTimersByTimeAsync(30000);
    expect(calls.visit.mock.calls[1].slice(0, 3)).toEqual([83, 3, true]);
  });
  it('does not move when opening a remote workspace or storage', async () => {
    calls.load.mockResolvedValue(state(58, 3));
    setup({ enter: false }); await flush(); await vi.advanceTimersByTimeAsync(60000);
    expect(calls.visit).not.toHaveBeenCalled();
  });
  it('retries entry after an initial read fails', async () => {
    calls.load.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(state(58, 3));
    calls.visit.mockResolvedValue({ node_id: 83, revision: 4 });
    setup(); await flush(); expect(calls.visit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30000);
    expect(calls.visit.mock.calls[0].slice(0, 3)).toEqual([83, 3, false]);
  });
  it('does not repeat an entry when the movement response is lost', async () => {
    calls.load.mockResolvedValue(state(58, 3)); calls.visit.mockRejectedValue(new Error('connection lost'));
    setup(); await flush();
    await vi.advanceTimersByTimeAsync(60000);
    expect(calls.visit).toHaveBeenCalledTimes(1);
  });
  it('shows a failed initial location read and clears the message when polling recovers', async () => {
    calls.load.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(state(83));
    calls.visit.mockResolvedValue({ node_id: 83, revision: 1 });
    const { result } = setup();
    await flush();
    expect(result.current.value).toBeNull();
    expect(result.error.value).not.toBe('');
    await vi.advanceTimersByTimeAsync(30000);
    expect(result.error.value).toBe('');
    expect(result.current.value?.node_id).toBe(83);
  });
  it('moves once on entry and uses a heartbeat for subsequent refreshes', async () => {
    calls.load.mockResolvedValue(state(83)); calls.visit.mockResolvedValue({ node_id: 83, revision: 2 });
    setup(); await flush();
    expect(calls.visit.mock.calls[0].slice(0, 3)).toEqual([83, 1, false]);
    await vi.advanceTimersByTimeAsync(30000);
    expect(calls.visit.mock.calls[1].slice(0, 3)).toEqual([83, 1, true]);
  });
  it('does not pull a character back after another tab moves it', async () => {
    calls.load.mockResolvedValue(state(83)); calls.visit.mockResolvedValue({ node_id: 83, revision: 2 });
    const { result } = setup(); await flush(); calls.load.mockResolvedValue(state(58, 3));
    await vi.advanceTimersByTimeAsync(60000);
    expect(calls.visit).toHaveBeenCalledTimes(1); expect(result.current.value?.node_id).toBe(58);
  });
  it('ignores delayed movement from an old session', async () => {
    calls.load.mockResolvedValue(state(null, 0)); let resolve: (value: unknown) => void = () => {};
    calls.visit.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    const { session, result } = setup(); await flush();
    calls.load.mockResolvedValue(state(58, 4)); calls.visit.mockResolvedValue({ node_id: 83, revision: 5 });
    session.value++; await flush(); resolve({ node_id: 999, revision: 1 }); await flush();
    expect(result.current.value?.node_id).not.toBe(999);
  });
  it('lets the lease expire while hidden and cancels polling on disposal', async () => {
    calls.load.mockResolvedValue(state(83)); calls.visit.mockResolvedValue({ node_id: 83, revision: 2 });
    setup(); await flush(); vi.stubGlobal('document', { visibilityState: 'hidden' });
    await vi.advanceTimersByTimeAsync(120000); expect(calls.visit).toHaveBeenCalledTimes(1);
    scopes[0].stop(); expect(vi.getTimerCount()).toBe(0);
  });
});

it('does not confuse a tile preview with the same yard on an old server or after a selection change', async () => {
  const cell = ref({ yard: 83, x: -2, y: 1 });
  const preview = { ...state(83, 9), destination: { node_id: 83 } };
  calls.load.mockResolvedValueOnce(preview);
  const { result } = setup({ explicitOnly: true, cell });
  await flush();
  await result.go();
  expect(calls.visit).not.toHaveBeenCalled();
  cell.value = { yard: 83, x: 1, y: 1 };
  calls.load.mockResolvedValue({ ...preview, destination: { node_id: 83, cell: cell.value } });
  await flush();
  calls.visit.mockResolvedValue({ node_id: null, revision: 10, cell: cell.value });
  await Promise.all([result.go(), result.go()]);
  expect(calls.visit).toHaveBeenCalledTimes(1);
  expect(calls.visit).toHaveBeenCalledWith(83, 9, false, expect.any(AbortSignal), cell.value);
  cell.value = { yard: 83, x: 2, y: 1 };
  await result.go();
  expect(calls.visit).toHaveBeenCalledTimes(1);
});

it('rechecks the selected yard when a passage opens without moving or changing the character revision', async () => {
  const cell = ref({ yard: 83, x: -2, y: 1 }), geometry = ref('blocked');
  const route = { node_id: 83, cell: cell.value };
  calls.load.mockResolvedValueOnce({ ...state(11, 9), destination: { ...route, blocked: 'WALK_UNEXPLORED' } });
  const { result } = setup({ explicitOnly: true, cell, geometry });
  await flush();
  cell.value = { ...cell.value };
  await flush();
  expect(calls.load).toHaveBeenCalledTimes(1);
  calls.load.mockResolvedValueOnce({ ...state(11, 9), destination: { ...route, duration_seconds: 8 } });
  geometry.value = 'detour';
  await flush();
  expect(calls.load).toHaveBeenCalledTimes(2);
  expect(result.destination.value?.duration_seconds).toBe(8);
  expect(calls.visit).not.toHaveBeenCalled();
});

it('walks only to the proposed common campsite, never silently continues to the disconnected yard', async () => {
  const via = { node_id: 7, name: 'Стоянка', distance_m: 22, duration_seconds: 15 };
  const destination = { node_id: 83, blocked: 'WALK_UNEXPLORED', via };
  calls.load.mockResolvedValue({ ...state(11, 9), destination });
  calls.visit.mockResolvedValue({ node_id: null, revision: 10, journey: { target_node_id: 7 } });
  const { result } = setup({ explicitOnly: true });
  await flush();
  expect(calls.visit).not.toHaveBeenCalled();
  await result.go();
  await result.go();
  expect(calls.visit).toHaveBeenCalledTimes(1);
  expect(calls.visit).toHaveBeenCalledWith(7, 9, false, expect.any(AbortSignal));
});
