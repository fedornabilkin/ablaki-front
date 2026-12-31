import { reactive } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import AtlasChronicle from '../src/components/pages/world/AtlasChronicle.vue';

const { read, subscribe } = vi.hoisted(() => ({ read: vi.fn(), subscribe: vi.fn() }));
vi.mock('../src/services/worldSocket', () => ({ subscribeSocket: subscribe }));
vi.mock('../src/services/api/worldActivity', () => ({ activityHistory: read, parseActivityPage: (value: unknown) => value }));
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

it('subscribes once after settling, resumes from the live cursor and drops stale or revoked frames', async () => {
  vi.useFakeTimers();
  const off = vi.fn(), sync = vi.fn(), lost = vi.fn();
  subscribe.mockReturnValue(off);
  read.mockResolvedValue({ ...page('Сосны'), cursor: 5, next_cursor: '5:2' });
  const props = reactive({ nodeId: 8, session: 1, world: false });
  const { root, app } = mountView(AtlasChronicle, () => ({ ...props, onReconcile: sync, onRevoked: lost }));
  await vi.advanceTimersByTimeAsync(400);
  props.nodeId = 9;
  await flushView();
  await vi.advanceTimersByTimeAsync(751);
  expect(subscribe).toHaveBeenCalledOnce();
  const [channel, params, receive, down] = subscribe.mock.calls[0];
  expect(channel).toBe('object');
  expect(params()).toEqual({ node: 9, after: 5 });
  const entry = { ...page('Новое').items[0], id: 'live', cursor: 6 };
  receive({ cursor: 5, items: [], reset: false });
  expect(sync).not.toHaveBeenCalled();
  receive({ cursor: 6, items: [entry], reset: false });
  receive({ cursor: 6, items: [entry], reset: false });
  expect(sync).toHaveBeenCalledExactlyOnceWith(9, [entry], false);
  expect(params()).toEqual({ node: 9, after: 6 });
  down(false);
  down(false);
  receive({ cursor: 7, items: [], reset: false });
  receive({ cursor: 7, items: [], reset: false });
  expect(sync).toHaveBeenCalledTimes(2);
  expect(sync).toHaveBeenLastCalledWith(9, [], true);
  await vi.advanceTimersByTimeAsync(61000);
  expect(read).toHaveBeenCalledTimes(2);
  props.nodeId = 10;
  await flushView();
  expect(off).toHaveBeenCalledOnce();
  receive({ cursor: 8, items: [{ ...entry, cursor: 8 }] });
  down(true);
  expect(lost).not.toHaveBeenCalled();
  expect(sync).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(751);
  const [, , fresh, revoke] = subscribe.mock.calls[1];
  revoke(true);
  fresh({ cursor: 8, items: [entry] });
  await flushView();
  expect(lost).toHaveBeenCalledExactlyOnceWith(10);
  expect(viewText(root)).not.toContain('Сосны');
  expect(sync).toHaveBeenCalledTimes(2);
  app.unmount();
  expect(off).toHaveBeenCalledTimes(2);
});

it('reconciles on an expired replay window and restarts once from fresh history', async () => {
  vi.useFakeTimers();
  const off = vi.fn(), sync = vi.fn();
  subscribe.mockReturnValue(off);
  read.mockResolvedValueOnce({ items: [], cursor: 42 }).mockResolvedValueOnce({ items: [], cursor: 3 });
  const { app } = mountView(AtlasChronicle, () => ({ nodeId: 1, session: 1, world: true, onReconcile: sync }));
  await vi.advanceTimersByTimeAsync(751);
  subscribe.mock.calls[0][2]({ cursor: 3, items: [], reset: true });
  await flushView();
  await vi.advanceTimersByTimeAsync(751);
  expect(sync).toHaveBeenCalledExactlyOnceWith(1, [], true);
  expect(off).toHaveBeenCalledOnce();
  expect(subscribe).toHaveBeenCalledTimes(2);
  expect(subscribe.mock.calls[1][0]).toBe('world');
  expect(subscribe.mock.calls[1][1]()).toEqual({ node: 1, after: 3 });
  app.unmount();
});

it('shows a live arrival once, even when replayed by the socket', async () => {
  vi.useFakeTimers();
  subscribe.mockReturnValue(vi.fn());
  read.mockResolvedValueOnce({ items: [], cursor: 3 });
  const place = { id: 7, root_id: 1, label: 'Стоянка' };
  const child = { ...place, id: 8, parent_id: 7, label: 'Сосны1' };
  const locked = { ...child, id: 9, label: 'Закрыто', actions: [{ code: 'open', allowed: false }] };
  const { root, app } = mountView(AtlasChronicle, () => ({ nodeId: 7, session: 1, world: false, place, children: [child, locked] }));
  await vi.advanceTimersByTimeAsync(751);
  const entry = { ...page('Старое имя').items[0], node_id: 8, world_id: 1 };
  const receive = subscribe.mock.calls[0][2];
  receive({ cursor: 5, items: [entry] });
  receive({ cursor: 5, items: [entry] });
  receive({ cursor: 8, items: [{ ...entry, id: 'x', cursor: 6, node_id: 9 },
    { ...entry, id: 'y', cursor: 7, world_id: 2 }, { ...entry, id: 'z', cursor: 8, node_id: 12 }] });
  await flushView();
  expect(viewText(root).split('Сосны1')).toHaveLength(2);
  expect(viewText(root)).not.toMatch(/Закрыто|Старое имя/);
  expect(read).toHaveBeenCalledOnce();
  app.unmount();
});

it('reconciles once for a map-only purchase and a new child, ignoring replay, another map and stale session', async () => {
  vi.useFakeTimers();
  const sync = vi.fn();
  subscribe.mockReturnValue(() => {});
  read.mockResolvedValue({ items: [], cursor: 5, next_cursor: null });
  const props = reactive({ nodeId: 9, session: 1, world: false });
  const { app } = mountView(AtlasChronicle, () => ({ ...props, onReconcile: sync }));
  await vi.advanceTimersByTimeAsync(751);
  const [, params, receive] = subscribe.mock.calls[0];
  const signal = (map: number, cursor: number, items: unknown[] = []) => receive({
    cursor, items, reset: false, mapChange: { map, revision: cursor },
  });
  signal(8, 6);
  signal(9, 7);
  signal(9, 7);
  expect(sync).toHaveBeenCalledExactlyOnceWith(9, [], true);
  const placement = { id: 'new', type: 'world.construction.started', node_id: 35, cursor: 8 };
  signal(9, 8, [placement]);
  expect(sync).toHaveBeenLastCalledWith(9, [placement], true);
  expect(params().after).toBe(8);
  props.session++;
  await flushView();
  signal(9, 9);
  expect(sync).toHaveBeenCalledTimes(2);
  app.unmount();
});

it('observes the selected market only while open, using the same cursor and reusing the market feed inside', async () => {
  vi.useFakeTimers();
  const off = vi.fn(), observe = vi.fn(), sync = vi.fn();
  subscribe.mockReturnValue(off);
  read.mockResolvedValue({ items: [], cursor: 5, next_cursor: null });
  const props = reactive({ nodeId: 4, session: 1, world: false, observeNode: undefined as number | undefined });
  const { app } = mountView(AtlasChronicle, () => ({ ...props, onObserved: observe, onReconcile: sync }));
  await vi.advanceTimersByTimeAsync(751);
  const main = subscribe.mock.calls[0][2];
  main({ reset: false, cursor: 7, items: [] });
  props.observeNode = 32;
  await flushView();
  const [, address, update, disconnect] = subscribe.mock.calls[1];
  expect(address()).toEqual({ node: 32, after: 7 });
  const trade = { id: 't', node_id: 32, cursor: 9, type: 'world.market.sold' };
  update({ reset: false, cursor: 9, items: [{ ...trade, node_id: 33 }, trade] });
  update({ reset: false, cursor: 9, items: [trade] });
  expect(observe).toHaveBeenCalledExactlyOnceWith(32, [trade], false);
  expect(sync).not.toHaveBeenCalled();
  disconnect(false);
  update({ reset: false, cursor: 10, items: [] });
  expect(observe).toHaveBeenLastCalledWith(32, [], true);
  props.observeNode = 4;
  await flushView();
  expect(off).toHaveBeenCalledOnce();
  expect(subscribe).toHaveBeenCalledTimes(2);
  update({ reset: false, cursor: 11, items: [{ ...trade, cursor: 11 }] });
  expect(observe).toHaveBeenCalledTimes(2);
  const local = { ...trade, node_id: 4 };
  main({ reset: false, cursor: 9, items: [local] });
  expect(observe).toHaveBeenLastCalledWith(4, [local], false);
  app.unmount();
  expect(off).toHaveBeenCalledTimes(2);
});

it('offers a personal timeline only with an owner and resets it on session changes', async () => {
  vi.useFakeTimers();
  read.mockResolvedValue(page('Карта'));
  const props = reactive<{ nodeId: number; session: number; world: boolean; owner?: number }>({ nodeId: 7, session: 1, world: false });
  const { root, app } = mountView(AtlasChronicle, () => ({ ...props }));
  const toggle = () => findView(root, n => n.props['aria-label'] === 'Личная хроника');
  try {
    expect(toggle()).toBeUndefined();
    props.owner = 9;
    await vi.advanceTimersByTimeAsync(251);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0][0]).toBe('object');
    toggle()!.props.onClick();
    await flushView();
    expect(viewText(root)).toContain('Личная хроника');
    expect(viewText(root)).not.toContain('Карта1');
    props.session++;
    await flushView();
    expect(viewText(root)).not.toContain('Личная хроника');
    expect(toggle()!.props['aria-pressed']).toBe(false);
  } finally { app.unmount(); }
});
