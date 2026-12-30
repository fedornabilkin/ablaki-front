import { reactive } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import WorldAtlas from '../src/components/pages/world/WorldAtlas.vue';
import WorldMapBoard from '../src/components/pages/world/WorldMapBoard.vue';
import PanMap from '../src/components/pages/world/PanMap.vue';
import WorldMapScene from '../src/components/pages/world/WorldMapScene.vue';
import type { WorldNode, WorldScreen } from '../src/entities/world/types';

vi.mock('../src/hooks/useToasts', () => ({ useToasts: () => ({}) }));
const mocks = vi.hoisted(() => ({ route: null as any, auth: null as any, read: vi.fn(), position: null as any }));
vi.mock('../src/components/pages/world/AtlasChronicle.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/hooks/useWorldPresence', () => ({
  useWorldPresence: () => ({ counts: { value: {} }, enabled: { value: true }, get current() { return mocks.position; } }),
}));
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('vuex', () => ({ useStore: () => mocks.auth }));
vi.mock('../src/services/api/world', () => ({ loadWorldScreen: mocks.read, worldError: () => 'Ошибка' }));

clientView(WorldAtlas, 'components/pages/world/WorldAtlas.vue');
clientView(WorldMapBoard, 'components/pages/world/WorldMapBoard.vue');
clientView(PanMap, 'components/pages/world/PanMap.vue');
clientView(WorldMapScene, 'components/pages/world/WorldMapScene.vue');

const bounds = { width: 5, height: 5, x: -2, y: -2 };
const home = { id: 8, label: 'Лесная', type: 'PLOT', details: { plot_kind: 'campsite' }, root_id: 1,
  status: 'active', parent_id: 4, coordinates: { x: 0, y: 1 }, map: bounds } as WorldNode;
const neighbour = { ...home, id: 9, label: 'Дальняя', coordinates: { x: 0, y: 0 } };
const city = { ...home, id: 4, type: 'SETTLEMENT' as const, label: 'Город', parent_id: null };
function page(node: WorldNode, items: WorldNode[] = []) {
  return { navigation: { node, breadcrumbs: node === city ? [city] : [city, node] },
    map: { bounds, node_id: node.id, items, cells: [] } } as WorldScreen;
}
function mount(construction?: { writable: boolean; status: string; locked?: boolean }) {
  const delayed = Promise.withResolvers<WorldScreen>();
  mocks.route = reactive({ fullPath: '/world/atlas/8', params: { id: '8' } });
  mocks.position = reactive({ value: null });
  mocks.auth = reactive({ state: { auth: { revision: 1 } }, getters: construction ? { 'auth/user': { id: 99 } } : {} });
  mocks.read.mockImplementation(async (id: number) => {
    if (mocks.auth.state.auth.revision !== 1) return page(city);
    if (id === 8 && construction) {
      const building = { ...home, type: 'BUILDING' as const, status: construction.status,
        details: { condition: 30, max_condition: 50 }, actions: [{ code: 'open', allowed: !construction.locked, reasons: [] }] };
      return { ...page(building), capabilities: { world_write: construction.writable } };
    }
    if (id === 8) return page(home);
    if (id === 4) return page(city, [home, neighbour]);
    return delayed.promise;
  });
  const { root, app } = mountView(WorldAtlas);
  const pane = () => findView(root, n => n.props.class?.includes('pan-map'));
  return { app, root, delayed, pane };
}
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('shows the main map before neighbours and keeps the same camera while the next level is loading', async () => {
  const { app, root, delayed, pane } = mount();
  await flushView();
  const camera = pane();
  expect(camera).toBeDefined();
  expect(viewText(root)).toContain('Лесная');
  expect(viewText(root)).toContain('Уровень');
  expect(viewText(root)).not.toContain('Постройки');
  const info = findView(root, n => n.props.class === 'info-trigger')!;
  expect(info.props.title).toContain('Лесная');
  info.props.onClick();
  await flushView();
  expect(viewText(root)).toContain('Постройки');
  info.props.onClick();
  expect(viewText(root)).not.toContain('Приобретён');
  expect(findView(root, n => n.tag === 'summary')).toBeDefined();
  expect(viewText(root)).not.toContain('Дальняя');
  expect(mocks.read.mock.calls).toEqual([[8, false, true], [4, false, true], [9, false, true]]);
  mocks.route.params.id = '9';
  mocks.route.fullPath = '/world/atlas/9';
  await flushView();
  expect(pane()).toBe(camera);
  delayed.resolve(page(neighbour));
  await flushView();
  expect(viewText(root)).toContain('Дальняя');
  expect(pane()).toBe(camera);
  expect(mocks.read).toHaveBeenCalledTimes(3);
  app.unmount();
});

it('does not replace the camera on a late seam and can focus the neighbour without navigation', async () => {
  const { app, root, delayed, pane } = mount();
  await flushView();
  const camera = pane();
  delayed.resolve(page(neighbour));
  await flushView();
  const button = findView(root, n => n.tag === 'button' && viewText(n).endsWith('Дальняя'));
  expect(button).toBeDefined();
  expect(findView(button!, n => n.props.style?.transform?.startsWith('rotate('))).toBeDefined();
  vi.stubGlobal('window', { innerHeight: 900 });
  button!.props.onClick();
  await flushView();
  expect(viewText(findView(root, n => n.props.class === 'card')!)).toContain('Дальняя');
  expect(findView(root, n => n.tag === 'a' && n.props.to === '/world/nodes/9')).toBeUndefined();
  expect(pane()).toBe(camera);
  expect(mocks.route.fullPath).toBe('/world/atlas/8');
  app.unmount();
});

it('leaves the main map usable on neighbour failure', async () => {
  const { app, root, delayed, pane } = mount();
  await flushView();
  const camera = pane();
  delayed.reject(new Error('offline'));
  await flushView();
  expect(pane()).toBe(camera);
  expect(viewText(root)).toContain('Обновите карту');
  expect(viewText(root)).not.toContain('Дальняя');
  app.unmount();
});

it('drops private data and late neighbours when the auth revision changes', async () => {
  const { app, root, delayed } = mount();
  await flushView();
  mocks.auth.state.auth.revision++;
  delayed.resolve(page(neighbour));
  await flushView();
  expect(viewText(root)).toContain('Город');
  expect(viewText(root)).not.toMatch(/Лесная|Дальняя/);
  app.unmount();
});

it('offers a visible pair in the same city without fetching it until requested', async () => {
  const { root, app } = mount();
  const a = { ...home, id: 21, coordinates: { x: -2, y: -1 }, label: 'Берег' };
  const b = { ...home, id: 22, coordinates: { x: -2, y: -2 }, label: 'Луг' };
  mocks.read.mockResolvedValueOnce(page(city, [home, a, b]));
  await flushView();
  expect(viewText(root)).toContain('нет общей стороны');
  expect(findView(root, n => n.tag === 'a' && viewText(n).includes('Берег ↔ Луг'))?.props.to)
    .toBe('/world/atlas/21?edge=22');
  expect(mocks.read.mock.calls.map(args => args[0])).toEqual([8, 4]);
  app.unmount();
});

it('ignores a foreign edge ID in a link and only exposes validated neighbours', async () => {
  const { root, app, delayed } = mount();
  mocks.route.query = { edge: '999' };
  await flushView();
  expect(viewText(root)).not.toContain('Показать границу');
  delayed.resolve(page(neighbour));
  await flushView();
  expect(viewText(root)).toContain('Показать границу');
  expect(mocks.read.mock.calls.map(args => args[0])).toEqual([8, 4, 9]);
  app.unmount();
});

it('takes the character location from presence and returns the camera without moving the player', async () => {
  const { root, delayed, app, pane } = mount();
  delayed.resolve(page(neighbour));
  await flushView();
  const camera = pane();
  const badge = () => findView(root, n => n.tag === 'button' && n.props.class === 'away');
  const info = () => findView(root, n => n.props.class === 'info-trigger')!;
  const header = () => viewText(findView(root, n => n.props.id === 'atlas-info')!);
  expect(findView(root, n => n.props.class === 'identity')).toBeUndefined();
  info().props.onClick();
  mocks.position.value = { node_id: 9, node_name: 'Дальняя' };
  await flushView();
  expect(header()).toContain('Лесная');
  expect(header()).not.toContain('Вы здесь');
  expect(badge()?.props['aria-label']).toContain('Дальняя');
  vi.stubGlobal('window', { innerHeight: 900 });
  badge()!.props.onClick();
  await flushView();
  expect(pane()).toBe(camera);
  expect(info().props.title).toContain('Дальняя');
  info().props.onClick();
  await flushView();
  expect(header()).toContain('Дальняя');
  expect(header()).toContain('Вы здесь');
  expect(badge()).toBeUndefined();
  mocks.position.value = { node_id: null, journey: { target_node_name: 'Город' } };
  await flushView();
  expect(header()).toContain('В пути');
  expect(header()).not.toContain('Вы здесь');
  mocks.position.value = { node_id: 56789 };
  await flushView();
  expect(badge()).toBeUndefined();
  expect(header()).not.toContain('56789');
  app.unmount();
});

it.each([
  ['constructing', true, false, true],
  ['paused', true, false, true],
  ['constructing', false, false, false],
  ['paused', true, true, false],
  ['active', true, false, false],
] as const)('uses an in-place construction button for %s with write access %s and locked %s', async (status, writable, locked, offered) => {
  const { app, root } = mount({ status, writable, locked });
  await flushView();
  const action = findView(root, n => n.tag === 'button' && viewText(n).includes('К строительству'));
  expect(Boolean(action)).toBe(offered);
  if (offered) expect(action!.props['aria-expanded']).toBe(false);
  expect(findView(root, n => n.tag === 'a' && viewText(n).includes('К строительству'))).toBeUndefined();
  app.unmount();
});

function press(root: Parameters<typeof findView>[0], label: string) {
  const button = findView(root, n => n.tag === 'button' && viewText(n).trim() === label);
  expect(button, label).toBeDefined();
  button!.props.onClick();
}

it('retains the last overview offline and retries just the focused camp, even away from the route', async () => {
  const { app, root, delayed, pane } = mount();
  await flushView();
  delayed.resolve(page(neighbour));
  await flushView();
  const camera = pane();
  vi.stubGlobal('window', { innerHeight: 900 });
  findView(root, n => n.tag === 'button' && viewText(n).endsWith('Дальняя'))!.props.onClick();
  await flushView();
  mocks.read.mockClear().mockRejectedValueOnce(new Error('offline'));
  press(root, 'Обновить карту');
  await flushView();
  expect(pane()).toBe(camera);
  expect(viewText(root)).toContain('Дальняя');
  expect(mocks.read.mock.calls).toEqual([[9, false, true]]);
  const retry = Promise.withResolvers<WorldScreen>();
  mocks.read.mockReturnValueOnce(retry.promise);
  press(root, 'Повторить');
  press(root, 'Повторить');
  await flushView();
  expect(pane()).toBe(camera);
  expect(mocks.read.mock.calls).toEqual([[9, false, true], [9, false, true]]);
  retry.resolve(page({ ...neighbour, label: 'Восстановленная' }));
  await flushView();
  expect(viewText(root)).toContain('Восстановленная');
  expect(viewText(root)).not.toContain('Повторить');
  app.unmount();
});

it.each([403, 404])('discards an already rendered map on HTTP %i, including cached children and neighbours', async status => {
  const { app, root, delayed, pane } = mount();
  await flushView();
  delayed.resolve(page(neighbour));
  await flushView();
  expect(viewText(root)).toContain('Дальняя');
  mocks.read.mockClear().mockRejectedValueOnce({ response: { status } });
  press(root, 'Обновить карту');
  await flushView();
  expect(pane()).toBeUndefined();
  expect(viewText(root)).not.toMatch(/Лесная|Дальняя/);
  expect(mocks.read.mock.calls).toEqual([[8, false, true]]);
  mocks.read.mockResolvedValueOnce(page({ ...home, label: 'Открытая' })).mockResolvedValueOnce(page(city, [home]));
  press(root, 'Повторить');
  await flushView();
  expect(viewText(root)).toContain('Открытая');
  expect(viewText(root)).not.toMatch(/Лесная|Дальняя/);
  expect(mocks.read.mock.calls.map(([id]) => id)).toEqual([8, 8, 4]);
  app.unmount();
});

it('does not restore the old session on a delayed manual refresh', async () => {
  const { app, root, delayed } = mount();
  await flushView();
  delayed.resolve(page(neighbour));
  await flushView();
  const reply = Promise.withResolvers<WorldScreen>();
  mocks.read.mockReturnValueOnce(reply.promise);
  press(root, 'Обновить карту');
  mocks.auth.state.auth.revision++;
  await flushView();
  reply.resolve(page({ ...home, label: 'Старая сессия' }));
  await flushView();
  expect(viewText(root)).toContain('Город');
  expect(viewText(root)).not.toMatch(/Старая сессия|Дальняя|Лесная/);
  app.unmount();
});
