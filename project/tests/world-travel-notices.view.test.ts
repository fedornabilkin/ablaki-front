import { afterEach, expect, it, vi } from 'vitest';
import { defineComponent, h, provide, ref } from 'vue';
import WorldPage from '../src/components/pages/world/WorldPage.vue';
import WorldTravel from '../src/components/pages/world/WorldTravel.vue';
import WorldTravelNotice from '../src/components/pages/world/WorldTravelNotice.vue';
import { travelRequiredNode } from '../src/services/api/world';
import { useSimpleWorldCommand } from '../src/hooks/useSimpleWorldCommand';
import { useWorldPresence, worldTravelKey } from '../src/hooks/useWorldPresence';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';

const calls = vi.hoisted(() => ({
  load: vi.fn(), visit: vi.fn(), build: vi.fn(), command: vi.fn(), push: vi.fn(),
  updateGuard: vi.fn(), leaveGuard: vi.fn(),
}));
vi.mock('../src/services/api/worldPresence', () => ({ loadPresence: calls.load, visitNode: calls.visit }));
vi.mock('../src/services/worldSocket', () => ({ subscribeSocket: () => () => {} }));
vi.mock('../src/services/api/simpleWorld', async original => ({
  ...await original<typeof import('../src/services/api/simpleWorld')>(), activeBuild: calls.build, command: calls.command,
}));
vi.mock('../src/store/world', () => ({ useWorldStore: () => ({
  capabilities: { world_write: true, world_read: true }, node: null, breadcrumbs: [],
  load: vi.fn(), setSession: vi.fn(), cancel: vi.fn(), invalidate: vi.fn(),
}) }));
vi.mock('vue-router', async original => ({
  ...await original<typeof import('vue-router')>(),
  useRoute: () => ({ path: '/world/nodes/4', params: { id: '4' }, matched: [{}], meta: {}, hash: '' }),
  useRouter: () => ({ push: calls.push }), onBeforeRouteUpdate: calls.updateGuard, onBeforeRouteLeave: calls.leaveGuard,
}));
vi.mock('vuex', () => ({ useStore: () => ({ state: { auth: { revision: 1 } }, getters: { 'auth/user': { id: 8 } }, dispatch: vi.fn() }) }));
vi.mock('naive-ui', async original => {
  const block = (tag: string) => defineComponent({ setup: (_, { slots, attrs }) => () => h(tag, attrs, slots.default?.()) });
  return { ...await original<typeof import('naive-ui')>(), NAlert: block('aside'), NButton: block('button'),
    NTooltip: defineComponent({ setup: (_, { slots }) => () => slots.trigger?.() }),
    NModal: defineComponent({ props: { show: Boolean }, setup: (p, { slots }) => () => p.show
      ? h('section', { role: 'dialog' }, [slots.header?.(), slots.default?.(), slots.footer?.()]) : null }) };
});
clientView(WorldPage, 'components/pages/world/WorldPage.vue');
clientView(WorldTravelNotice, 'components/pages/world/WorldTravelNotice.vue');
clientView(WorldTravel, 'components/pages/world/WorldTravel.vue');
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('keeps the player on the page until they choose to pause and go to the requested URL', async () => {
  calls.build.mockResolvedValue({ id: 81, node_id: 4, parent_id: 3 });
  calls.command.mockResolvedValue({ work: { ended_at: 170 } });
  const view = mountView(WorldPage);
  try {
    await flushView();
    const [update] = calls.updateGuard.mock.calls[0], [leave] = calls.leaveGuard.mock.calls[0];
    const to = (path: string, fullPath = path) => ({ path, fullPath, params: {}, matched: [{}] });
    expect(await update(to('/world/nodes/3'))).toBe(true);
    expect(await update(to('/world/nodes/12'))).toBe(false);
    await flushView();
    const dialog = () => findView(view.root, n => n.props.role === 'dialog');
    expect(viewText(dialog()!)).toContain('Чтобы уйти, приостановите работу.');
    findView(dialog()!, n => n.tag === 'button' && viewText(n) === 'Остаться')!.props.onClick();
    await flushView();
    expect(dialog()).toBeUndefined();
    expect(calls.command).not.toHaveBeenCalled();
    expect(await leave(to('/forum', '/forum?page=2'))).toBe(false);
    await flushView();
    expect(calls.push).not.toHaveBeenCalled();
    calls.build.mockResolvedValue(null);
    await findView(dialog()!, n => n.tag === 'button' && viewText(n).includes('Приостановить и перейти'))!.props.onClick();
    await flushView();
    expect(calls.command).toHaveBeenCalledWith('builds/81/stop', {}, expect.any(String));
    expect(calls.push).toHaveBeenCalledWith('/forum?page=2');
    expect(dialog()).toBeUndefined();
  } finally { view.app.unmount(); }
});

it('does not navigate on a replayed stop when a new shift is active', async () => {
  calls.build.mockResolvedValue({ id: 81, node_id: 4, parent_id: 3 });
  calls.command.mockRejectedValueOnce(new Error('lost')).mockResolvedValue({ work: { ended_at: 170 } });
  const view = mountView(WorldPage);
  try {
    await flushView();
    const [leave] = calls.leaveGuard.mock.calls[0];
    expect(await leave({ path: '/forum', fullPath: '/forum', params: {}, matched: [{}] })).toBe(false);
    await flushView();
    const pause = () => findView(view.root, n => n.tag === 'button' && viewText(n).includes('Приостановить и перейти'))!.props.onClick();
    await pause(); await flushView();
    calls.build.mockResolvedValue({ id: 82, node_id: 6, parent_id: 3 });
    await pause(); await flushView();
    expect(calls.command.mock.calls[1]).toEqual(calls.command.mock.calls[0]);
    expect(calls.push).not.toHaveBeenCalled();
    calls.build.mockResolvedValue(null);
    await pause(); await flushView();
    expect(calls.command).toHaveBeenLastCalledWith('builds/82/stop', {}, expect.any(String));
    expect(calls.push).toHaveBeenCalledWith('/forum');
  } finally { view.app.unmount(); }
});

it('uses a regular object action button to start walking from the map', () => {
  const go = vi.fn();
  const view = mountView(WorldTravel, () => ({
    current: { node_id: 2, revision: 1 }, destinationLabel: 'Стоянка',
    destination: { node_id: 42, position: { world_id: 1, x: 10, y: 0 }, distance_m: 10, speed_m_s: 1, duration_seconds: 10 },
    busy: false, error: '', onGo: go,
  }));
  try {
    const button = findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Идти к объекту «Стоянка»')!;
    expect(button.props.circle).toBeFalsy();
    button.props.onClick();
    expect(go).toHaveBeenCalledOnce();
  } finally { view.app.unmount(); }
});

it.each([1200, 1201])('uses one server route for the notice and departure at %i seconds', async seconds => {
  vi.stubGlobal('document', { visibilityState: 'visible' });
  const point = { world_id: 1, x: 0, y: 0 }, end = { ...point, x: 1500 };
  const state = { enabled: true, current: { node_id: 2, revision: 7, position: point }, counts: {}, serverTime: 100,
    destination: { node_id: 42, position: end, speed_m_s: 1.25, distance_m: 1500, duration_seconds: seconds } };
  calls.load.mockResolvedValue(state);
  const view = mountView(defineComponent({ setup() {
    const node = ref(42);
    provide(worldTravelKey, { node, label: ref('Лесной приют'), presence: useWorldPresence(node, ref(1)) });
    return () => h(WorldTravelNotice, { nodeId: 42, session: 1 });
  } }));
  try {
    await flushView();
    expect(calls.load).toHaveBeenCalledTimes(1);
    expect(calls.visit).not.toHaveBeenCalled();
    expect(viewText(view.root)).toContain('Лесной приют');
    expect(viewText(view.root)).toContain('1,5 км');
    expect(viewText(view.root)).toContain(seconds === 1200 ? '20 мин' : '20 мин 1 с');
    expect(viewText(view.root).includes('туда и обратно')).toBe(seconds > 1200);
    const walking = { ...state.current, node_id: null, revision: 8, journey: {
      target_node_id: 42, started_at: 100, arrives_at: 100 + seconds, from: point, to: end,
    } };
    calls.visit.mockResolvedValue(walking);
    calls.load.mockResolvedValue({ ...state, current: walking });
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Идти к объекту'))!.props.onClick();
    await flushView();
    expect(calls.visit.mock.calls.filter(([, , heartbeat]) => !heartbeat).map(row => row.slice(0, 3))).toEqual([[42, 7, false]]);
    expect(viewText(view.root)).toContain('В пути');
    expect(findView(view.root, n => n.tag === 'button')).toBeUndefined();
    expect(viewText(view.root)).not.toContain('туда и обратно');
  } finally { view.app.unmount(); }
});

it('uses the required object when the player opens a repair from the parent map', async () => {
  vi.stubGlobal('document', { visibilityState: 'visible' });
  const point = { world_id: 1, x: 0, y: 0 };
  calls.load.mockImplementation(async id => ({ enabled: true, current: { node_id: 2, revision: 3, position: point },
    counts: {}, destination: { node_id: id, position: point, distance_m: 15, speed_m_s: 1.5, duration_seconds: 10 } }));
  calls.visit.mockResolvedValue({ node_id: null, revision: 4 });
  calls.command.mockRejectedValueOnce({ isAxiosError: true, response: {
    status: 409, data: { code: 'TRAVEL_REQUIRED', message: 'Дойдите до объекта.', details: { node_id: 31 } },
  } });
  const view = mountView(defineComponent({ setup() {
    const parent = ref(10);
    provide(worldTravelKey, { node: parent, label: ref('Родительский объект'), presence: useWorldPresence(parent, ref(1)) });
    const work = useSimpleWorldCommand(ref('8.31.build'), ref(1));
    return () => work.travelNode.value ? h(WorldTravelNotice, { nodeId: work.travelNode.value, session: 1 })
      : h('button', { onClick: () => work.submit('builds/81/start') }, 'Ремонтировать');
  } }));
  try {
    await flushView();
    await findView(view.root, n => n.tag === 'button' && viewText(n) === 'Ремонтировать')!.props.onClick();
    await flushView();
    expect(viewText(view.root)).toContain('Объект №31');
    expect(calls.visit).not.toHaveBeenCalled();
    findView(view.root, n => n.tag === 'button')!.props.onClick();
    await flushView();
    expect(calls.visit.mock.calls.map(row => row.slice(0, 3))).toEqual([[31, 3, false]]);
  } finally { view.app.unmount(); }
});

it('takes the destination only from a typed travel error', () => {
  const cause = (code: string, node_id: unknown) => ({ isAxiosError: true, response: { data: { code, details: { node_id } } } });
  expect(travelRequiredNode(cause('TRAVEL_REQUIRED', 31))).toBe(31);
  expect(travelRequiredNode(cause('MARKET_VISIT_REQUIRED', 73))).toBe(73);
  expect(travelRequiredNode(cause('ACCESS_DENIED', 31))).toBeNull();
  expect(travelRequiredNode(cause('TRAVEL_REQUIRED', '31'))).toBeNull();
});

it.each([7, 6, undefined])('automatically walks only on the exact same-camp start revision %s', async autoRevision => {
  vi.stubGlobal('document', { visibilityState: 'visible' });
  const position = { world_id: 1, x: 0, y: 0 };
  const state = { enabled: true, current: { node_id: 2, revision: 7, position }, counts: {}, serverTime: 100,
    destination: { node_id: 42, position, speed_m_s: 1.25, distance_m: 10, duration_seconds: 8 } };
  const current = { node_id: 42, revision: 8, position };
  calls.load.mockResolvedValueOnce(state).mockResolvedValue({ ...state, current });
  calls.visit.mockResolvedValue(current);
  const onArrived = vi.fn();
  const view = mountView(WorldTravelNotice, () => ({ nodeId: 42, session: 1, autoRevision, onArrived }));
  try {
    await flushView();
    await flushView();
    const moves = calls.visit.mock.calls.filter(([, , heartbeat]) => !heartbeat);
    expect(moves.map(r => r.slice(0,3))).toEqual(autoRevision === 7 ? [[42,7,false]] : []);
    expect(onArrived).toHaveBeenCalledTimes(autoRevision === 7 ? 1 : 0);
  } finally { view.app.unmount(); }
});

it.each([true, false])('explains a blocked crossing without automatic departure (entrance %s)', async passage => {
  vi.stubGlobal('document', { visibilityState: 'visible' });
  const point = { world_id: 1, x: 0, y: 0 };
  calls.load.mockResolvedValue({ enabled: true, serverTime: 100, current: { node_id: 2, revision: 7, position: point }, counts: {},
    destination: { node_id: 42, position: { ...point, x: 4 }, speed_m_s: 1.5, distance_m: 4, duration_seconds: 3, passage_blocked: passage, blocked: 'WALK_UNEXPLORED' } });
  const view = mountView(defineComponent({ setup() {
    const node = ref(42);
    provide(worldTravelKey, { node, label: ref('Шахта'), presence: useWorldPresence(node, ref(1)) });
    return () => h(WorldTravelNotice, { nodeId: 42, session: 1, autoRevision: 7 });
  } }));
  try {
    await flushView();
    expect(calls.visit).not.toHaveBeenCalled();
    expect(viewText(view.root)).toContain(passage ? 'Проверьте вход' : 'неисследованные клетки уровня 6');
    expect(viewText(view.root)).not.toContain('В пути');
    expect(findView(view.root, n => n.tag === 'button')).toBeUndefined();
  } finally { view.app.unmount(); }
});

it('offers only the authorised yard before the bed and never starts the next leg by itself', async () => {
  vi.stubGlobal('document', { visibilityState: 'visible' });
  const point = { world_id: 1, x: 0, y: 0 };
  const state = { enabled: true, serverTime: 100, current: { node_id: 2, revision: 7, position: point }, counts: {},
    destination: { node_id: 42, position: { ...point, x: 4 }, speed_m_s: 1.5, distance_m: 4, duration_seconds: 3,
      blocked: 'WALK_UNEXPLORED', via: { node_id: 41, name: 'Огород', distance_m: 22.361, duration_seconds: 15 } } };
  calls.load.mockResolvedValue(state);
  const view = mountView(defineComponent({ setup() {
    const node = ref(42);
    provide(worldTravelKey, { node, label: ref('Грядка'), presence: useWorldPresence(node, ref(1)) });
    return () => h(WorldTravelNotice, { nodeId: 42, session: 1, autoRevision: 7 });
  } }));
  try {
    await flushView();
    expect(calls.visit).not.toHaveBeenCalled();
    expect(viewText(view.root)).toContain('Огород');
    expect(viewText(view.root)).toContain('15 с');
    const arrived = { ...state.current, node_id: 41, revision: 8 };
    calls.visit.mockResolvedValue(arrived);
    calls.load.mockResolvedValue({ ...state, current: arrived, destination: { ...state.destination, via: undefined, blocked: undefined } });
    findView(view.root, n => n.tag === 'button')!.props.onClick();
    await flushView();
    expect(calls.visit.mock.calls.map(row => row.slice(0, 3))).toEqual([[41, 7, false]]);
    expect(viewText(view.root)).toContain('Идти к объекту');
  } finally { view.app.unmount(); }
});

it('shows the in-flight leg after reload instead of suggesting another departure', async () => {
  const point = { world_id: 1, x: 0, y: 0 };
  const view = mountView(defineComponent({ setup: () => () => h(WorldTravel, { notice: true, serverTime: 105,
    busy: false, error: '', destinationLabel: 'Грядка', current: { node_id: null, revision: 8, position: point, journey: {
      target_node_id: 41, target_node_name: 'Огород', started_at: 100, arrives_at: 115, from: point, to: { ...point, x: 20 } } },
    destination: { node_id: 42, position: { ...point, x: 22 }, speed_m_s: 1.5, distance_m: 22, duration_seconds: 15, blocked: 'WALK_UNEXPLORED' } }) }));
  try {
    await flushView();
    expect(viewText(view.root)).toContain('В пути · Огород');
    expect(viewText(view.root)).not.toContain('неисследованные');
    expect(findView(view.root, n => n.tag === 'button')).toBeUndefined();
  } finally { view.app.unmount(); }
});
