import { reactive } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import AtlasChronicle from '../src/components/pages/world/AtlasChronicle.vue';

const read = vi.hoisted(() => vi.fn());
vi.mock('../src/services/api/worldActivity', () => ({ activityHistory: read }));
clientView(AtlasChronicle, 'components/pages/world/AtlasChronicle.vue');
const page = (name: string) => ({ items: [1, 2, 3, 4].map(id => ({
  id: String(id), cursor: 6 - id, type: 'world.character.arrived', server_time: 12345, node_name: name + id,
})) });
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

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

it('opens cached events, reads older pages only on demand and returns to the map', async () => {
  vi.useFakeTimers();
  const back = vi.fn();
  const first = { ...page('Лес'), next_cursor: '5:2' };
  const older = { ...first.items[0], id: 'older', cursor: 1, node_name: 'Долина' };
  read.mockResolvedValueOnce(first).mockResolvedValueOnce({ items: [older], next_cursor: null });
  const { root, app } = mountView(AtlasChronicle, () => ({ nodeId: 7, session: 1, world: false, onReturnToMap: back }));
  await vi.advanceTimersByTimeAsync(251);
  const button = (name: string) => findView(root, n => n.tag === 'button' && viewText(n).includes(name));
  const toggle = button('Все')!;
  expect(toggle.props['aria-expanded']).toBe(false);
  expect(button('Показать ещё')).toBeUndefined();
  toggle.props.onClick();
  await flushView();
  expect(read).toHaveBeenCalledTimes(1);
  expect(viewText(root)).toContain('Лес4');
  const more = button('Показать ещё')!;
  more.props.onClick();
  more.props.onClick();
  await flushView();
  expect(read).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenLastCalledWith('object', 7, expect.any(AbortSignal), '5:2');
  expect(viewText(root)).toContain('Долина');
  expect(button('Показать ещё')).toBeUndefined();
  button('Вернуться к карте')!.props.onClick();
  await flushView();
  expect(back).toHaveBeenCalledOnce();
  expect(toggle.props['aria-expanded']).toBe(false);
  expect(viewText(root)).not.toContain('Долина');
  toggle.props.onClick();
  await flushView();
  expect(viewText(root)).toContain('Долина');
  expect(read).toHaveBeenCalledTimes(2);
  app.unmount();
});

it('distinguishes empty history from denied access and keeps the world id when retrying', async () => {
  vi.useFakeTimers();
  read.mockResolvedValueOnce({ items: [], next_cursor: null }).mockRejectedValueOnce({ response: { status: 403 } });
  const { root, app } = mountView(AtlasChronicle, () => ({ nodeId: 3, session: 1, world: true }));
  await vi.advanceTimersByTimeAsync(251);
  expect(read.mock.calls[0].slice(0, 2)).toEqual(['world', 3]);
  expect(viewText(root)).toContain('Здесь пока нет событий.');
  findView(root, n => n.props['aria-label'] === 'Обновить хронику')!.props.onClick();
  await flushView();
  await vi.advanceTimersByTimeAsync(251);
  expect(viewText(root)).toContain('недоступна');
  expect(viewText(root)).not.toMatch(/нет событий|Все|Показать ещё/);
  expect(read.mock.calls[1].slice(0, 2)).toEqual(['world', 3]);
  app.unmount();
});

it('clears displayed events if the next page denies access', async () => {
  vi.useFakeTimers();
  read.mockResolvedValueOnce({ ...page('Скрыто'), next_cursor: '7:3' }).mockRejectedValueOnce({ response: { status: 403 } });
  const { root, app } = mountView(AtlasChronicle, () => ({ nodeId: 7, session: 1, world: false }));
  await vi.advanceTimersByTimeAsync(251);
  findView(root, n => n.tag === 'button')!.props.onClick();
  await flushView();
  findView(root, n => n.tag === 'button' && viewText(n).includes('Показать ещё'))!.props.onClick();
  await flushView();
  expect(viewText(root)).not.toMatch(/Скрыто|Показать ещё/);
  expect(viewText(root)).toContain('недоступна');
  app.unmount();
});

it('puts the latest visible event first and ignores an older page after leaving the node', async () => {
  vi.useFakeTimers();
  const late = Promise.withResolvers<ReturnType<typeof page>>();
  const spotlight = { ...page('Стоянка').items[0], id: 'new', cursor: 6 };
  read.mockResolvedValueOnce({ ...page('Город'), spotlight, next_cursor: '6:2' })
    .mockReturnValueOnce(late.promise).mockResolvedValueOnce({ items: [], next_cursor: null });
  const props = reactive({ nodeId: 7, session: 1, world: false });
  const { root, app } = mountView(AtlasChronicle, () => ({ ...props }));
  await vi.advanceTimersByTimeAsync(251);
  expect(viewText(findView(root, n => n.tag === 'li')!)).toContain('Стоянка1');
  findView(root, n => n.tag === 'button')!.props.onClick();
  await flushView();
  findView(root, n => n.tag === 'button' && viewText(n).includes('Показать ещё'))!.props.onClick();
  props.nodeId++;
  await flushView();
  expect(read.mock.calls[1][2].aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(251);
  late.resolve(page('Чужая'));
  await flushView();
  expect(viewText(root)).toContain('Здесь пока нет событий.');
  expect(viewText(root)).not.toMatch(/Город|Стоянка|Чужая/);
  app.unmount();
});
