import { reactive } from 'vue';
import { rememberBudgetReturn, takeBudgetReturn } from '../src/entities/world/atlasBudgetReturn';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import WorldAtlas from '../src/components/pages/world/WorldAtlas.vue';
import AtlasCellActions from '../src/components/pages/world/AtlasCellActions.vue';
import AtlasPlacement from '../src/components/pages/world/AtlasPlacement.vue';
import { rowHeight, spacing } from '../src/entities/world/mapScene';
import type { WorldNode, WorldScreen } from '../src/entities/world/types';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';

vi.mock('../src/hooks/useToasts', () => ({ useToasts: () => ({}) }));
const mocks = vi.hoisted(() => ({ router: { options: { history: { state: { position: 2 } } },
  push: vi.fn(), beforeEach: vi.fn(), afterEach: vi.fn() }, auth: null as any, read: vi.fn(), templates: vi.fn() }));
vi.mock('vuex', () => ({ useStore: () => mocks.auth }));
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '8' }, fullPath: '/world/atlas/8' }), useRouter: () => mocks.router,
}));
vi.mock('../src/services/api/world', () => ({ loadWorldScreen: mocks.read, worldError: () => 'Ошибка' }));
vi.mock('../src/services/api/simpleWorld', () => ({ templates: mocks.templates }));
vi.mock('../src/hooks/useWorldPresence', () => ({
  useWorldPresence: () => ({ counts: { value: {} }, enabled: { value: false } }),
}));
vi.mock('../src/components/pages/world/WorldHeroFinances.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('../src/components/pages/world/AtlasChronicle.vue', async () => {
  const { h } = await import('vue');
  return { __esModule: true, default: {
    inheritAttrs: false,
    render(this: any) { return h('div', { class: 'chronicle-probe', ...this.$attrs }); },
  } };
});
// Drive real atlas viewport events without depending on browser pointer capture.
vi.mock('../src/components/pages/world/WorldMapBoard.vue', async () => {
  const { h } = await import('vue');
  return { default: {
    inheritAttrs: false,
    props: ['viewport', 'geography', 'selection', 'selectedNode', 'selectMarker', 'clearSelection', 'choose', 'map'],
    methods: { frameAt() {} },
    render(this: any) { return h('div', { class: 'probe', ...this.$props }); },
  } };
});
clientView(WorldAtlas, 'components/pages/world/WorldAtlas.vue');
clientView(AtlasCellActions, 'components/pages/world/AtlasCellActions.vue');
clientView(AtlasPlacement, 'components/pages/world/AtlasPlacement.vue');
afterEach(() => vi.resetAllMocks());

const bounds = { x: -2, y: -2, width: 5, height: 5 };
function make(id: number, type: WorldNode['type'], parent_id: number | null, label: string, x = 0) {
  return { id, type, parent_id, label, coordinates: { x, y: 0 }, map: bounds, root_id: 1, status: 'active',
    details: { plot_kind: 'campsite' }, owned_by_me: id === 8, has_finances: true,
    permissions: { storage: id === 8, manage: id === 8 }, actions: [{ code: 'build', allowed: id === 8, reasons: [] }],
  } as WorldNode;
}
const city = make(4, 'SETTLEMENT', 3, 'Город');
const path = [make(1, 'WORLD', null, 'Мир'), make(2, 'COUNTRY', 1, 'Страна'), make(3, 'REGION', 2, 'Регион'), city];
const home = make(8, 'PLOT', 4, 'Сосны'), other = make(9, 'PLOT', 4, 'Ручей', 1);
const shop = { ...make(10, 'BUILDING', 8, 'Моя стройка'), status: 'paused' };
function screen(node: WorldNode, items: WorldNode[]): WorldScreen {
  return { navigation: { node, breadcrumbs: node === city ? path : [...path, node] },
    capabilities: { world_write: true, storage_v2: true }, camps: [],
    map: { bounds, node_id: node.id, items, cells: [{ x: 1, y: 0, state: 'open' }] },
  } as WorldScreen;
}
async function mount(allowed = true, writable = true, pages?: Map<number, WorldScreen>) {
  mocks.auth = reactive({ state: { auth: { revision: 1 } }, getters: { 'auth/user': { id: 12 } } });
  mocks.read.mockImplementation(async (id: number) => {
    if (pages?.has(id)) return pages.get(id);
    if (id === 8) {
      const page = screen({ ...home, actions: [{ code: 'build', allowed, reasons: [] }] }, [shop]);
      page.capabilities!.world_write = writable;
      return page;
    }
    if (id === 9) return screen(other, []);
    if (id === 4) return screen(city, [home, other]);
    throw new Error('unavailable');
  });
  const { root, app } = mountView(WorldAtlas);
  const board = () => findView(root, n => n.props.class === 'probe')!.props;
  const pan = async (x: number, zoom = 1) => {
    board().viewport({ track: true, zoom, view: {
      x: (x + .5) * spacing - 480 / zoom, y: (x + .5) * rowHeight - 300 / zoom, width: 960 / zoom, height: 600 / zoom,
    } });
    await flushView();
  };
  await flushView();
  await pan(0);
  const tools = async (label: string) => {
    const info = findView(root, n => n.props.class === 'info-trigger')!;
    if (!info.props['aria-expanded']) { info.props.onClick(); await flushView(); }
    findView(root, n => n.props['aria-label'] === label)!.props.onClick();
    await flushView();
    expect(findView(root, n => n.tag === 'a' && n.props.to?.includes?.('/world/nodes/'))).toBeUndefined();
    return viewText(root).includes('Для размещения выберите свободную клетку.');
  };
  return { app, board, root, pan, tools };
}

it.each([
  [false, 'REGION', {}, 'Карта региона'],
  [true, 'REGION', {}, 'Карта региона'],
  [false, 'SETTLEMENT', { settlement_kind: 'city' }, 'Карта города'],
  [true, 'SETTLEMENT', { settlement_kind: 'city' }, 'Карта города'],
  [true, 'SETTLEMENT', { settlement_kind: 'village' }, 'Карта деревни'],
  [false, 'SETTLEMENT', {}, 'Карта поселения'],
  [false, 'PLOT', { plot_kind: 'campsite' }, 'Карта стоянки'],
  [true, 'PLOT', { plot_kind: 'campsite' }, 'Карта стоянки'],
  [true, 'PLOT', { plot_kind: 'square' }, 'Карта площади'],
  [false, 'PLOT', { plot_kind: 'garden' }, 'Карта огорода'],
  [false, 'PLOT', {}, 'Карта участка'],
] as const)('labels the loaded map by type (country=%s, %s, %j)', async (country, type, details, expected) => {
  const parents = country ? path.slice(0, 2) : [path[0]];
  if (type !== 'REGION') parents.push({ ...path[2], parent_id: parents.at(-1)!.id });
  if (type === 'PLOT') parents.push(city);
  if ('plot_kind' in details && details.plot_kind === 'garden') parents.push({ ...home, id: 7 });
  const current = { ...make(8, type, parents.at(-1)!.id, 'Сосны'), details };
  const page = screen(current, []);
  page.navigation!.breadcrumbs = [...parents, current];
  const { root, app } = await mount(true, true, new Map([[8, page]]));
  onTestFinished(() => app.unmount());
  expect(viewText(findView(root, n => n.props.class === 'toolbar')!)).not.toContain('Карта');
  expect(findView(root, n => n.props.class === 'level')!.props.title).toBe(expected);
  if (!country) expect(viewText(root)).not.toContain('Страна');
});

it('keeps the scene mark but switches card, budget, build and storage controls at a seam and a vacant tile', async () => {
  const { app, board, root, pan, tools } = await mount();
  const storage = () => findView(root, n => n.props['aria-label'] === 'Хранилище объекта');
  const firstFact = () => findView(root, n => n.props.class === 'facts')!.children.find(n => n.tag === 'button' || n.tag === 'div');
  expect(firstFact()?.props.class).toBe('occupants');
  expect(firstFact()?.props['aria-label']).toBe('0 игроков');
  expect(storage()).toBeDefined();
  board().selectMarker(shop);
  await flushView();
  const enter = findView(root, n => n.props['aria-label'] === 'Открыть карту объекта')!;
  expect(enter.props.title).toBe('Открыть карту объекта');
  expect(findView(enter, n => n.tag === 'i')?.props.icon).toBe('magnifying-glass-plus');
  expect(viewText(root)).toContain('К строительству');
  expect(await tools('Постройки')).toBe(true);
  expect(await tools('Предметы')).toBe(true);
  await pan(5);
  expect(storage()).toBeUndefined();
  expect(firstFact()?.props.class).toBe('occupants');
  expect(board().selectedNode?.id).toBe(shop.id);
  expect(board().selection).toEqual([{ x: 0, y: 0 }]);
  expect(viewText(root)).toContain('Ручей');
  expect(findView(root, n => n.props.class === 'budget')).toBeUndefined();
  expect(viewText(root)).not.toMatch(/Моя стройка|К строительству|Бюджет/);
  expect(await tools('Постройки')).toBe(false);
  expect(await tools('Предметы')).toBe(false);
  await pan(10);
  expect(storage()).toBeUndefined();
  expect(viewText(root)).toContain('Нет открытого объекта');
  expect(findView(root, n => n.props.class === 'level')!.props.title).toBe('Карта местности');
  expect(viewText(root)).not.toMatch(/Моя стройка|К строительству|Бюджет/);
  await pan(0);
  expect(storage()).toBeDefined();
  expect(viewText(root)).toContain('Моя стройка');
  expect(findView(root, n => n.props.class === 'level')!.props.title).toBe('Карта стоянки');
  expect(viewText(root)).toContain('К строительству');
  expect(findView(root, n => n.props.class === 'budget')).toBeDefined();
  await pan(5);
  expect(storage()).toBeUndefined();
  board().clearSelection();
  await pan(0);
  expect(storage()).toBeDefined();
  expect(board().selection).toEqual([]);
  expect(viewText(root)).not.toContain('К строительству');
  app.unmount();
});

it('restores an object only on its own level after a zoom round trip, never a placement', async () => {
  const { app, board, root, pan } = await mount();
  board().selectMarker(shop);
  await pan(0, .2);
  expect(board().map.node_id).toBe(city.id);
  expect(board().selectedNode).toBeUndefined();
  expect(board().selection).toEqual([]);
  expect(viewText(root)).not.toMatch(/Моя стройка|К строительству/);
  await pan(0);
  expect(board().selectedNode?.id).toBe(shop.id);
  expect(viewText(root)).toContain('К строительству');
  await pan(0, .2);
  board().selectMarker(other);
  await pan(5);
  expect(board().selectedNode).toBeUndefined();
  expect(board().selection).toEqual([]);
  await pan(5, .2);
  expect(board().selectedNode?.id).toBe(other.id);
  expect(board().selection).toEqual([{ x: 1, y: 0 }]);
  await pan(0);
  expect(board().selectedNode).toBeUndefined();
  expect(mocks.templates).not.toHaveBeenCalled();
  mocks.templates.mockResolvedValue([]);
  board().choose({ x: 1, y: 0 });
  await flushView();
  expect(board().selection).toHaveLength(1);
  expect(mocks.templates).not.toHaveBeenCalled();
  findView(root, n => n.tag === 'button' && n.props['aria-label'] === 'Разместить объект')!.props.onClick();
  await flushView();
  expect(mocks.templates.mock.calls).toEqual([[home.id, false, { x: 1, y: 0 }]]);
  await pan(0, .2);
  await pan(0);
  expect(board().selection).toEqual([]);
  expect(mocks.templates.mock.calls).toEqual([[home.id, false, { x: 1, y: 0 }]]);
  app.unmount();
});

it('restores a room card only on its own building map and drops it on session change', async () => {
  const building = make(15, 'BUILDING', home.id, 'Дом');
  const room = make(16, 'ROOM', building.id, 'Комната');
  const pages = new Map<number, WorldScreen>();
  const route = [...path, home, building, room];
  for (const node of [home, building, room]) {
    const end = route.indexOf(node) + 1;
    const page = screen(node, route.slice(end, end + 1));
    page.navigation!.breadcrumbs = route.slice(0, end);
    pages.set(node.id, page);
  }
  const { app, board, pan, root } = await mount(true, true, pages);
  await pan(0, 5);
  expect(board().map.node_id).toBe(building.id);
  board().selectMarker(room);
  await flushView();
  expect(board().selectedNode?.id).toBe(room.id);
  await pan(0, 25);
  expect(board().map.node_id).toBe(room.id);
  expect(board().selectedNode).toBeUndefined();
  await pan(0, 5);
  expect(board().selectedNode?.id).toBe(room.id);
  expect(viewText(root)).toContain(room.label);
  await pan(0, 25);
  mocks.auth.state.auth.revision++;
  await flushView();
  await pan(0, 5);
  expect(board().map.node_id).toBe(building.id);
  expect(board().selectedNode).toBeUndefined();
  app.unmount();
});

it('forgets land selection across the seam and an object mark after a session change', async () => {
  const { app, board, pan } = await mount();
  await pan(5);
  board().choose({ x: 6, y: 0 });
  await flushView();
  expect(board().selection).toHaveLength(1);
  await pan(0);
  expect(board().selection).toEqual([]);
  expect(mocks.templates).not.toHaveBeenCalled();
  board().selectMarker(shop);
  await pan(5);
  expect(board().selectedNode?.id).toBe(shop.id);
  mocks.auth.state.auth.revision++;
  await flushView();
  expect(board().selectedNode).toBeUndefined();
  expect(board().selection).toEqual([]);
  app.unmount();
});

it.each([[false, true], [true, false]])('does not infer building access from ownership alone (build %s, write %s)', async (allowed, writable) => {
  const { app, board, pan, tools } = await mount(allowed, writable);
  await pan(5);
  await pan(0);
  expect(await tools('Постройки')).toBe(false);
  expect(await tools('Предметы')).toBe(writable);
  board().choose({ x: 1, y: 0 });
  await flushView();
  expect(mocks.templates).not.toHaveBeenCalled();
  app.unmount();
});

it('retains a selected neighbour across cache pressure without opening interiors along the way', async () => {
  const pages = new Map<number, WorldScreen>();
  const region = path[2];
  const cities = [city, make(20, 'SETTLEMENT', region.id, 'Второй', 1), make(21, 'SETTLEMENT', region.id, 'Третий', 2)];
  function add(route: WorldNode[], children: WorldNode[]) {
    const node = route.at(-1)!;
    pages.set(node.id, { ...screen(node, children), navigation: { node, breadcrumbs: route } } as WorldScreen);
  }
  add(path.slice(0, 3), cities);
  const marker = make(901, 'BUILDING', other.id, 'Соседская мастерская');
  const denied = 102;
  let id = 100;
  for (const town of cities) {
    const route = [...path.slice(0, 3), town], plots: WorldNode[] = [];
    for (let x = -2; x <= 2; x++) for (let y = -1; y <= 1; y++) {
      const plot = town === city && !y && x === 0 ? home : town === city && !y && x === 1 ? other
        : { ...make(id++, 'PLOT', town.id, 'Участок'), coordinates: { x, y } };
      if (plot.id === denied) plot.actions = [{ code: 'open', allowed: false, reasons: [] }];
      const object = plot === other ? marker : make(1000 + plot.id, 'BUILDING', plot.id, 'Склад');
      plots.push(plot);
      add([...route, plot], [object]);
    }
    add(route, plots);
  }
  const { app, board, pan, root } = await mount(true, true, pages);
  onTestFinished(() => app.unmount());
  async function visit(x: number) {
    await pan(x * 5);
    for (let i = 0; i < 6; i++) await flushView();
    const ids = board().geography.map((t: { node: WorldNode }) => t.node.id);
    expect(ids.length).toBeLessThanOrEqual(36);
    expect(new Set(ids).size).toBe(ids.length);
    return ids;
  }
  await visit(1);
  board().selectMarker(marker);
  const first = await visit(1);
  for (let x = 2; x <= 12; x++) await visit(x);
  const far = await visit(12);
  expect(far).toContain(home.id);
  expect(far).toContain(other.id);
  expect(first.some((id: number) => !far.includes(id))).toBe(true);
  expect(viewText(root)).not.toMatch(/Соседская мастерская|Бюджет/);
  const turn = mocks.read.mock.calls.length;
  await visit(11);
  expect(mocks.read.mock.calls.length).toBe(turn);
  for (let x = 10; x >= 1; x--) await visit(x);
  expect(viewText(root)).toContain(marker.label);
  const reads = mocks.read.mock.calls.map(([id]) => id);
  expect(reads).not.toContain(denied);
  expect(reads.filter(id => id >= 1000)).toEqual([]);
  expect(reads.filter(id => id === other.id)).toHaveLength(1);
});

it('rebinds the card to fresh server data without warming the child again and drops a locked selection', async () => {
  vi.useFakeTimers();
  const { app, board, root } = await mount();
  onTestFinished(() => { app.unmount(); vi.useRealTimers(); });
  board().selectMarker(shop);
  await vi.advanceTimersByTimeAsync(100);
  const live = () => findView(root, n => n.props.class === 'chronicle-probe')!.props;
  const finish = { node_id: 10, type: 'world.construction.finished', world_id: 1 };
  const built = { ...shop, label: 'Готовая мастерская', status: 'active' } as WorldNode;
  mocks.read.mockClear().mockResolvedValueOnce(screen(home, [built]));
  live().onReconcile(8, [finish], false);
  await vi.advanceTimersByTimeAsync(600);
  expect(mocks.read.mock.calls).toEqual([[8, false, true]]);
  expect(viewText(root)).toContain(built.label);
  expect(viewText(root)).not.toContain('К строительству');
  expect(board().selection).toEqual([{ x: 0, y: 0 }]);
  expect(board().selectedNode.id).toBe(10);
  mocks.read.mockResolvedValueOnce(screen(home, [{ ...built, actions: [{ code: 'open', allowed: false, reasons: [] }] }]));
  live().onReconcile(8, [], true);
  await vi.advanceTimersByTimeAsync(600);
  expect(board().selectedNode).toBeUndefined();
  expect(viewText(root)).not.toContain(built.label);
  expect(mocks.read).toHaveBeenCalledTimes(2);
});

it('ignores an in-flight reconciliation after crossing a seam and clears the page on denied access', async () => {
  vi.useFakeTimers();
  const { app, pan, root } = await mount();
  onTestFinished(() => { app.unmount(); vi.useRealTimers(); });
  const recover = (id: number) => findView(root, n => n.props.class === 'chronicle-probe')!.props.onReconcile(id, [], true);
  const late = Promise.withResolvers<WorldScreen>();
  mocks.read.mockReturnValueOnce(late.promise);
  recover(8);
  await vi.advanceTimersByTimeAsync(201);
  await pan(5);
  late.resolve(screen({ ...home, label: 'Устаревшая карта' }, []));
  await flushView();
  expect(viewText(root)).toContain('Ручей');
  expect(findView(root, n => n.props.class === 'budget')).toBeUndefined();
  expect(viewText(root)).not.toContain('Устаревшая карта');
  mocks.read.mockRejectedValueOnce({ response: { status: 403 } });
  recover(9);
  await vi.advanceTimersByTimeAsync(201);
  expect(viewText(root)).toContain('Доступ к карте изменился');
  expect(viewText(root)).not.toContain('Ручей');
});

it.each(['stale', 'denied'] as const)('handles a late %s response to manual refresh after a pan', async result => {
  const { app, root, pan } = await mount();
  onTestFinished(() => app.unmount());
  const late = Promise.withResolvers<WorldScreen>();
  mocks.read.mockReturnValueOnce(late.promise);
  findView(root, n => n.tag === 'button' && viewText(n).includes('Обновить карту'))!.props.onClick();
  await pan(5);
  expect(viewText(root)).toContain('Ручей');
  expect(findView(root, n => n.props.class === 'budget')).toBeUndefined();
  if (result === 'stale') late.resolve(screen({ ...home, label: 'Устаревшая карта' }, []));
  else late.reject({ response: { status: 403 } });
  await flushView();
  expect(viewText(root)).not.toContain('Устаревшая карта');
  if (result === 'stale') expect(viewText(root)).toContain('Ручей');
  else {
    expect(viewText(root)).not.toMatch(/Ручей|Сосны/);
    expect(viewText(root)).toContain('Доступ к карте изменился');
  }
});

it('clears both layers on a world_read denial delivered in a successful HTTP response', async () => {
  vi.useFakeTimers();
  const { app, root } = await mount();
  onTestFinished(() => { app.unmount(); vi.useRealTimers(); });
  mocks.read.mockResolvedValueOnce({ navigation: null, map: null, capabilities: { world_read: false } });
  findView(root, n => n.props.class === 'chronicle-probe')!.props.onReconcile(8, [], true);
  await vi.advanceTimersByTimeAsync(201);
  expect(viewText(root)).not.toMatch(/Ручей|Сосны|Моя стройка/);
  expect(viewText(root)).toContain('Доступ к карте изменился');
});

it.each([
  [[], 'Неизведанная территория'],
  [['REGION'], 'Неизведанная территория'],
  [['COUNTRY', 'REGION'], 'Неизведанная территория'],
  [['COUNTRY'], 'Неизведанная страна'],
] as const)('does not invent a country in a vacant world slot with %j', async (types, title) => {
  const world = make(8, 'WORLD', null, 'Мир');
  world.root_id = world.id;
  const children = types.map((t, i) => ({ ...make(12 + i, t, 8, 'N' + i, -i), root_id: 8 }));
  const page = screen(world, children);
  page.navigation!.breadcrumbs = [world];
  const { root, board, app } = await mount(true, true, new Map([[8, page]]));
  onTestFinished(() => app.unmount());
  board().choose({ x: 1, y: 0 });
  await flushView();
  expect(viewText(root)).toContain(title);
  expect(board().selectedNode).toBeUndefined();
});

it('keeps placement and zoom in the dock and reaches both survey levels without duplicate controls', async () => {
  const page = screen(home, []);
  Object.assign(page.map!, { can_expand: true, exploration: { allowed: true, level: 2,
    survey: { level: 5, maps: [{ x: 1, y: 0, grid: '0000000000222000000000000', below: [] }], blocked: [] } } });
  const { root, app, board } = await mount(true, true, new Map([[home.id, page]]));
  const dock = () => findView(root, n => n.props.class === 'dock')!;
  const button = (label: string) => findView(dock(), n => n.props['aria-label'] === label);
  const lens = (label: string, icon: string) => {
    const control = button(label)!;
    expect(control?.props.title).toBe(label);
    expect(findView(control, n => n.tag === 'i')?.props.icon).toBe(icon);
  };
  board().choose({ x: 0, y: 1 });
  await vi.waitFor(() => lens('Исследовать', 'search'));
  expect(button('Открыть карту участка')).toBeUndefined();
  board().choose({ x: 1, y: 0 });
  await flushView();
  lens('Открыть карту участка', 'magnifying-glass-plus');
  expect(button('Исследовать')).toBeUndefined();
  expect(button('Разместить объект')).toBeDefined();
  expect(button('Разместить предмет')).toBeDefined();
  expect(viewText(root)).not.toMatch(/Клетки внутри|Разместить объект|Разместить предмет/);
  const zoom = async (z: number) => {
    const width = 900 / z, height = 600 / z;
    board().viewport({ track: true, zoom: z, pivot: { x: .5, y: .5 },
      view: { x: spacing * 1.5 - width / 2, y: rowHeight * 1.5 - height / 2, width, height } });
    await flushView();
  };
  await zoom(5);
  board().choose({ x: 5, y: 1 });
  await flushView();
  lens('Исследовать', 'search');
  expect(button('Открыть карту участка')).toBeUndefined();
  board().choose({ x: 5, y: 0 });
  await flushView();
  expect(board().map.cells).toHaveLength(3);
  expect(viewText(root)).toContain('Ряд 3/5');
  lens('Открыть карту участка', 'magnifying-glass-plus');
  expect(button('Разместить объект')).toBeUndefined();
  await zoom(25);
  board().choose({ x: 25, y: 0 });
  await flushView();
  expect(viewText(root)).toContain('без доплаты');
  expect(button('Открыть карту участка')).toBeUndefined();
  expect(button('Исследовать')).toBeUndefined();
  expect(board().map.cells.filter((p: any) => p.state === 'open' && Math.abs(p.x - 25) <= 2)).toHaveLength(25);
  expect(board().selection).toEqual([{ x: 25, y: 0 }]);
  await zoom(1);
  expect(board().selection).toEqual([]);
  expect(board().map.cells).toContainEqual({ x: 1, y: 0, state: 'open' });
  expect(mocks.templates).not.toHaveBeenCalled();
  app.unmount();
});

it('keeps the construction panel for the owner of a placed storage without opening its map', async () => {
  const box = { ...shop, type: 'CHEST', owned_by_me: true, status: 'constructing',
    actions: [{ code: 'open', allowed: false, reasons: [] }] } as WorldNode;
  const { root, app, board } = await mount(true, true, new Map([[home.id, screen(home, [box])]]));
  board().selectMarker(box);
  await flushView();
  expect(viewText(root)).toContain('К строительству');
  expect(findView(root, n => n.props.icon === 'magnifying-glass-plus')).toBeUndefined();
  expect(mocks.read.mock.calls.some(([id]) => id === box.id)).toBe(false);
  app.unmount();
});

it('does not open a virtual survey through a locked footprint or non-writable parent', async () => {
  for (const blocked of [true, false]) {
    const locked = { ...shop, coordinates: { x: 1, y: 0 }, actions: [{ code: 'open', allowed: false, reasons: [] }] };
    const page = screen(home, blocked ? [locked] : []);
    page.capabilities!.world_write = blocked;
    Object.assign(page.map!, { can_expand: true, exploration: { allowed: true, level: 2,
      survey: { level: 5, maps: [{ x: 1, y: 0, grid: '0000000000222000000000000', below: [] }], blocked: [] } } });
    const { app, board } = await mount(true, true, new Map([[home.id, page]]));
    board().viewport({ track: true, zoom: 5, pivot: { x: .5, y: .5 },
      view: { x: spacing * 1.5 - 90, y: rowHeight * 1.5 - 60, width: 180, height: 120 } });
    await flushView();
    expect(board().map.cells).toContainEqual({ x: 1, y: 0, state: 'open' });
    expect(mocks.read.mock.calls.some(([id]) => id === locked.id)).toBe(false);
    app.unmount();
  }
});

it.each(['available', 'denied', 'new history entry', 'different object'])('restores a budget return only on the fresh authorised map (%s)', async mode => {
  const first = await mount();
  first.board().selectMarker(shop);
  await flushView();
  expect(first.board().selectedNode?.id).toBe(shop.id);
  const target = { path: '/world/nodes/8', hash: '#finance', fullPath: '/world/nodes/8#finance' };
  const origin = { fullPath: '/world/atlas/8' };
  mocks.router.beforeEach.mock.calls.at(-1)![0](target, origin);
  mocks.router.afterEach.mock.calls.at(-1)![0](target, origin);
  first.app.unmount();
  if (mode === 'new history entry') mocks.router.options.history.state.position++;
  const changed = { ...shop, label: 'Обновлённая карточка', id: mode === 'different object' ? 77 : shop.id,
    coordinates: { x: 1, y: 1 }, actions: [{ code: 'open', allowed: mode !== 'denied', reasons: [] }] };
  const second = await mount(true, true, new Map([[home.id, screen(home, [changed])]]));
  if (mode === 'available') expect(second.board().selectedNode).toMatchObject({ label: changed.label, coordinates: changed.coordinates });
  else expect(second.board().selectedNode).toBeUndefined();
  second.app.unmount();
  const next = await mount();
  expect(next.board().selectedNode).toBeUndefined();
  next.app.unmount();
});

it('does not reuse the previous player’s map selection on session or account changes', () => {
  const router = {}, saved = { position: 3, owner: 7, session: 8, address: '/world/atlas/4', node: 4 };
  for (const [owner, session] of [[7,9],[8,8]]) {
    rememberBudgetReturn(router, saved);
    expect(takeBudgetReturn(router, 3, saved.address, owner, session)).toBeUndefined();
    expect(takeBudgetReturn(router, 3, saved.address, 7, 8)).toBeUndefined();
  }
});

it('attaches one caption to the controls with progress and attention only for the active selection', async () => {
  const build = { ...shop, details: { ...shop.details, work_progress: 47 } } as WorldNode;
  const page = screen(home, [build]);
  page.map!.attention = [{ id: build.id, own: ['repair'], below: false }];
  const { root, app, board } = await mount(true, true, new Map([[home.id, page]]));
  try {
    board().selectMarker(build);
    await flushView();
    const dock = findView(root, n => n.props.class === 'dock')!;
    const name = findView(dock, n => n.props.class === 'dock-caption')!;
    expect(name.parent).toBe(dock);
    expect(name.props.title).toBe(build.label);
    expect(viewText(name)).toContain(build.label);
    expect(findView(name, n => n.props.class === 'attention')?.props.title).toBe('Нужен ремонт');
    expect(findView(name, n => n.props.role === 'progressbar')?.props['aria-valuenow']).toBe(47);
    expect(findView(dock, n => n.props.class === 'dock-actions')?.parent).toBe(dock);
    board().choose({ x: 1, y: 0 });
    await flushView();
    expect(findView(root, n => n.props.class === 'dock-caption')).toBeUndefined();
    expect(findView(root, n => n.props['aria-label'] === 'Снять выбор')).toBeDefined();
  } finally { app.unmount(); }
});
