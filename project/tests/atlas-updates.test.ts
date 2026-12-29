import { effectScope, ref, shallowRef } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useAtlasUpdates } from '../src/components/pages/world/useAtlasUpdates';
import type { AtlasTile } from '../src/entities/world/campAtlas';
import type { Activity } from '../src/services/api/worldActivity';

const event = (id: number, type = 'world.construction.finished') => ({ node_id: id, type, world_id: 1 } as Activity);
function setup() {
  vi.useFakeTimers();
  const tile = shallowRef({ node: { id: 8, root_id: 1 }, map: { items: [
    { id: 10, parent_id: 8 }, { id: 11, parent_id: 8 }, { id: 12, parent_id: 8, actions: [{ code: 'open', allowed: false }] },
    { id: 13, parent_id: 8, status: 'archived' }, { id: 14, parent_id: 9 },
  ] } } as AtlasTile);
  const editing = ref(false), refresh = vi.fn().mockResolvedValue(undefined);
  const scope = effectScope();
  const actions = scope.run(() => useAtlasUpdates(() => tile.value, id => id !== 11, editing, refresh))!;
  return { tile, editing, refresh, scope, ...actions };
}
afterEach(() => vi.useRealTimers());

it('ignores other worlds, unrelated activity, hidden children, old cards and inaccessible markers', async () => {
  const { reconcile, refresh, scope } = setup();
  reconcile(9, [event(10)], true);
  reconcile(8, [event(10, 'world.character.arrived'), { ...event(10), world_id: 5 },
    event(11), event(12), event(13), event(14), event(95)], false);
  await vi.advanceTimersByTimeAsync(1000);
  expect(refresh).not.toHaveBeenCalled();
  scope.stop();
});

it('merges bursts, serializes a trailing update and rejects late results after moving away', async () => {
  const { tile, reconcile, refresh, scope } = setup();
  const waiting = Promise.withResolvers<void>();
  refresh.mockReturnValueOnce(waiting.promise);
  for (let n = 0; n < 40; n++) reconcile(8, [event(10)], true);
  await vi.advanceTimersByTimeAsync(201);
  expect(refresh).toHaveBeenCalledExactlyOnceWith(tile.value, new Set([10]), expect.any(Function));
  const valid = refresh.mock.calls[0][2];
  expect(valid()).toBe(true);
  for (let n = 0; n < 40; n++) reconcile(8, [event(10, 'world.building.repaired')], false);
  await vi.advanceTimersByTimeAsync(800);
  expect(refresh).toHaveBeenCalledOnce();
  waiting.resolve();
  await vi.advanceTimersByTimeAsync(201);
  expect(refresh).toHaveBeenCalledTimes(2);
  reconcile(8, [], true);
  tile.value = { ...tile.value, node: { ...tile.value.node, id: 9 } };
  expect(valid()).toBe(false);
  await vi.advanceTimersByTimeAsync(400);
  expect(refresh).toHaveBeenCalledTimes(2);
  reconcile(9, [], true);
  scope.stop();
  await vi.advanceTimersByTimeAsync(400);
  expect(refresh).toHaveBeenCalledTimes(2);
});

it('defers a visible change during construction and folds it into the existing read after an operation', async () => {
  const { reconcile, committed, editing, refresh, scope } = setup();
  editing.value = true;
  reconcile(8, [event(10, 'world.construction.started')], false);
  await vi.advanceTimersByTimeAsync(600);
  expect(refresh).not.toHaveBeenCalled();
  editing.value = false;
  committed(8);
  await vi.advanceTimersByTimeAsync(600);
  expect(refresh).toHaveBeenCalledOnce();
  expect(refresh.mock.calls[0][1]).toEqual(new Set([8, 10]));
  scope.stop();
});
