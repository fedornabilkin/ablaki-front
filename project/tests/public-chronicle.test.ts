import { effectScope, ref } from 'vue';
import { expect, it, vi } from 'vitest';
import * as api from '../src/services/api/worldActivity';
import * as socket from '../src/services/worldSocket';
import { useWorldActivity } from '../src/hooks/useWorldActivity';

const story = { id: 'visit:object', cursor: 5, version: 1, type: 'world.character.departed', server_time: 1,
  node_name: 'Город', world_id: 1, actor: null, items: [] };
const page = { items: [], cursor: 5, reset: false, next_cursor: null, stream_enabled: true };

it('only links a positive public destination confirmed by the server', () => {
  expect(api.parseActivity({ ...story, node_id: 7, map_node_id: 7 }).map_node_id).toBe(7);
  expect(api.parseActivity({ ...story, map_node_id: null })).toMatchObject({ node_name: 'Город', node_id: undefined });
  expect(api.parseActivity({ ...story, node_id: story.world_id, map_node_id: null }))
    .toMatchObject({ node_name: 'Город', node_id: undefined });
  for (const map_node_id of [undefined, '7', 8, -1, 0, 1.5]) {
    expect(api.parseActivity({ ...story, node_id: 7, map_node_id }).map_node_id).toBeUndefined();
  }
});

it('preserves the first fallback deadline across socket errors, suspends in the background and stops on recovery', async () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('document', doc);
  const history = vi.spyOn(api, 'activityHistory').mockResolvedValue(page);
  const sub = vi.spyOn(socket, 'subscribeSocket').mockReturnValue(() => {});
  const scope = effectScope();
  try {
    scope.run(() => useWorldActivity(ref('chronicle'), ref(null), ref(1), ref(0)));
    await vi.advanceTimersByTimeAsync(0);
    const [, , receive, down] = sub.mock.calls[0];
    receive(page);
    await vi.advanceTimersByTimeAsync(60000);
    expect(history).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 6; i++) { down(false); await vi.advanceTimersByTimeAsync(1000); }
    expect(history).toHaveBeenCalledTimes(2);
    expect(history.mock.calls[1][4]).toBe(5);
    doc.visibilityState = 'hidden';
    await vi.advanceTimersByTimeAsync(70000);
    expect(history).toHaveBeenCalledTimes(2);
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1100);
    expect(history).toHaveBeenCalledTimes(3);
    receive(page);
    await vi.advanceTimersByTimeAsync(90000);
    expect(history).toHaveBeenCalledTimes(3);
  } finally {
    scope.stop(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
  }
});

it('never downgrades a missing public feed to an unprojected subscription', async () => {
  vi.useFakeTimers();
  const history = vi.spyOn(api, 'activityHistory').mockRejectedValueOnce({ response: { status: 404 } }).mockResolvedValue(page);
  const sub = vi.spyOn(socket, 'subscribeSocket').mockReturnValue(() => {});
  const scope = effectScope();
  try {
    const feed = scope.run(() => useWorldActivity(ref('chronicle'), ref(null), ref(1), ref(0)))!;
    await vi.advanceTimersByTimeAsync(90000);
    expect(history).toHaveBeenCalledTimes(1);
    expect(sub).not.toHaveBeenCalled();
    expect(feed.error.value).toContain('Публичная хроника пока недоступна');
    await feed.reload();
    expect(sub).toHaveBeenCalledTimes(1);
    expect(feed.error.value).toBe('');
  } finally {
    scope.stop(); vi.restoreAllMocks(); vi.useRealTimers();
  }
});
