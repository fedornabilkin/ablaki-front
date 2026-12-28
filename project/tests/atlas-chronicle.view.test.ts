import { reactive } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import AtlasChronicle from '../src/components/pages/world/AtlasChronicle.vue';

const read = vi.hoisted(() => vi.fn());
vi.mock('../src/services/api/worldActivity', () => ({ activityHistory: read }));
clientView(AtlasChronicle, 'components/pages/world/AtlasChronicle.vue');
const page = (name: string) => ({ items: [1, 2, 3, 4].map(id => ({
  id: String(id), type: 'world.character.arrived', server_time: 12345, node_name: name + id,
})) });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

it('limits recent events and rejects old history arriving after a pan or session change', async () => {
  vi.useFakeTimers();
  const late = Promise.withResolvers<ReturnType<typeof page>>();
  read.mockReturnValueOnce(late.promise).mockResolvedValueOnce(page('Город'));
  const props = reactive({ nodeId: 7, session: 1, world: false });
  const { root, app } = mountView(AtlasChronicle, () => ({ ...props }));
  await vi.advanceTimersByTimeAsync(251);
  props.nodeId = 8;
  await flushView();
  expect(read.mock.calls[0][2].aborted).toBe(true);
  props.nodeId = 9;
  await flushView();
  await vi.advanceTimersByTimeAsync(251);
  late.resolve(page('Чужая'));
  await flushView();
  expect(read.mock.calls.map(c => c[1])).toEqual([7, 9]);
  expect(viewText(root)).toContain('Город3');
  expect(viewText(root)).not.toMatch(/Город4|Чужая/);
  findView(root, n => n.tag === 'button')!.props.onClick();
  await flushView();
  expect(viewText(root)).toContain('Город4');
  props.session++;
  await flushView();
  expect(viewText(root)).not.toContain('Город');
  app.unmount();
  await vi.advanceTimersByTimeAsync(251);
  expect(read).toHaveBeenCalledTimes(2);
});
