import { reactive } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import SettlementWorld from '../src/components/pages/demo/SettlementWorld.vue';
import SettlementScene from '../src/components/pages/demo/SettlementScene.vue';
import { plotCenter, settlementMap } from '../src/entities/demo/settlement';
import { parseWorldNode } from '../src/services/api/world';
import PanMap from '../src/components/pages/demo/PanMap.vue';
import { loadWorldScreen } from '../src/services/api/world';
import type { WorldScreen } from '../src/entities/world/types';

const route = reactive({ query: {} as { node?: string } });
vi.mock('vue-router', () => ({ useRoute: () => route }));
vi.mock('naive-ui', () => ({ NModal: {}, NPopover: {} }));
vi.mock('../src/services/api/world', async original => ({ ...await original<typeof import('../src/services/api/world')>(), loadWorldScreen: vi.fn() }));
vi.mock('../src/components/navbar/MobileNav.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/RequestState.vue', () => ({ default: { render: () => null } }));
clientView(SettlementScene, 'components/pages/demo/SettlementScene.vue');
clientView(PanMap, 'components/pages/demo/PanMap.vue');
clientView(SettlementWorld, 'components/pages/demo/SettlementWorld.vue');

function sample(id: number, label: string) {
  const town = { id, label, type: 'SETTLEMENT', parent_id: null };
  return {
    navigation: { node: town, breadcrumbs: [town] },
    map: { items: [{ id: id + 1, type: 'PLOT', label: 'Стоянка', details: {}, coordinates: { x: 0, y: 1 }, child_count: 2 }] },
  } as unknown as WorldScreen;
}
it('loads the home settlement and discards a late response from a previous map', async () => {
  const load = vi.mocked(loadWorldScreen);
  const city = sample(10, 'Город');
  const home = sample(20, 'Дом');
  home.navigation!.breadcrumbs.unshift(city.navigation!.node);
  let resolve!: (value: WorldScreen) => void;
  load.mockResolvedValueOnce(home).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  const { root, app } = mountView(SettlementWorld);
  await flushView();
  expect(load.mock.calls).toEqual([[null], [10]]);
  load.mockResolvedValueOnce(sample(33, 'Заречье'));
  route.query.node = '33';
  await flushView();
  resolve(city);
  await flushView();
  expect(viewText(root)).toContain('Заречье');
  expect(viewText(root)).not.toContain('Город');
  expect(findView(root, n => n.props.to === '/world/nodes/34')).toBeDefined();
  expect(findView(root, n => n.props.to?.query?.node === '34')).toBeDefined();
  app.unmount();
});

it.each([true, false])('opens the selected land in the world and offers expansion only to the owner (owned %s)', async owned => {
  const town = sample(10, 'Город');
  town.navigation!.node.owned_by_me = owned;
  Object.assign(town, { capabilities: { world_write: true } });
  Object.assign(town.map!, {
    node_id: 10, can_expand: true, bounds: { x: -1, y: -1, width: 3, height: 3 },
    cells: [{ x: 0, y: 1, state: 'open' }, { x: 1, y: 1, state: 'discovered' }],
    pricing: { paid_cells: 0, base_price: '10.0000', bulk_minimum: 3, discount_bps: 0 },
    exploration: { allowed: true, level: 1 },
  });
  route.query.node = '10';
  vi.mocked(loadWorldScreen).mockResolvedValueOnce(town);
  const { root, app } = mountView(SettlementWorld);
  await flushView();
  const board = findView(root, n => n.props.class?.includes('board'))!;
  const step = async (key: string) => {
    board.props.onKeydownCapture({ shiftKey: true, key, target: { closest: () => true }, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    await flushView();
    return findView(root, n => n.props.to?.query?.cell)!;
  };
  expect(viewText(root)).toContain('Участок приобретён');
  const buy = await step('ArrowRight');
  expect(buy.props.to).toEqual({ path: '/world/nodes/10', query: { cell: '1,1' }, hash: '#map' });
  expect(viewText(buy)).toContain(owned ? 'К покупке' : 'Открыть на карте');
  expect(viewText(root).includes('Цена участка')).toBe(owned);
  const explore = await step('ArrowDown');
  expect(explore.props.to.query.cell).toBe('1,0');
  expect(viewText(explore)).toContain(owned ? 'К исследованию' : 'Открыть на карте');
  expect(viewText(root)).toContain('Не исследован');
  app.unmount();
  delete route.query.node;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mountMap() {
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  function paint() {
    const callbacks = Array.from(frames.values());
    frames.clear();
    callbacks.forEach(cb => cb(16));
  }
  const { root, app } = mountView(PanMap, () => ({
    label: 'Карта', area: { width: 1300, height: 900 }, focus: { x: 450, y: 360 },
  }));
  const pane = findView(root, n => n.props.class?.includes('pan-map'))!;
  pane.getBoundingClientRect = vi.fn(() => ({ left: 10, top: 20, width: 500, height: 400 }));
  return { root, app, pane, frames, paint };
}

it('pans only with the active pointer, swallows drag clicks, then allows a fresh tap', async () => {
  const { app, pane } = mountMap();
  const point = { pointerId: 7, isPrimary: true, clientX: 120, clientY: 210, target: pane, button: 0 };
  const click = { detail: 1, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  const touch = { cancelable: true, preventDefault: vi.fn() };
  pane.props.onPointerdown(point);
  pane.props.onPointermove({ ...point, pointerId: 8, clientX: 180 });
  pane.props.onPointermove({ ...point, clientY: 207 });
  await flushView();
  expect(pane.props.class).not.toContain('dragging');
  pane.props.onTouchmove(touch);
  expect(touch.preventDefault).not.toHaveBeenCalled();
  pane.props.onPointermove({ ...point, clientX: 175 });
  pane.props.onTouchmove(touch);
  expect(touch.preventDefault).toHaveBeenCalledOnce();
  await flushView();
  expect(pane.props.class).toContain('dragging');
  pane.props.onPointerup(point);
  pane.props.onClickCapture(click);
  expect(click.stopPropagation).toHaveBeenCalledTimes(1);
  pane.props.onPointerdown(point);
  pane.props.onPointerup(point);
  pane.props.onClickCapture(click);
  expect(click.stopPropagation).toHaveBeenCalledTimes(1);
  pane.props.onPointerdown(point);
  pane.props.onPointercancel(point);
  pane.props.onPointermove({ ...point, clientX: 175 });
  await flushView();
  expect(pane.props.class).not.toContain('dragging');
  app.unmount();
});

it('shares zoom limits and reset between the buttons, wheel and keyboard', async () => {
  const { root, app, pane, paint } = mountMap();
  const button = (label: string) => findView(root, n => n.props['aria-label'] === label)!;
  const plus = button('Приблизить карту'), minus = button('Отдалить карту');
  const percent = findView(root, n => n.props.class === 'percent')!;
  const wheel = { deltaY: -100, deltaMode: 0, clientX: 120, clientY: 210, preventDefault: vi.fn() };
  pane.props.onWheel({ ...wheel, ctrlKey: true });
  expect(wheel.preventDefault).not.toHaveBeenCalled();
  pane.props.onWheel(wheel);
  paint();
  await flushView();
  expect(wheel.preventDefault).toHaveBeenCalledOnce();
  expect(viewText(percent)).toBe('125%');
  for (let i = 0; i < 10; i++) plus.props.onClick();
  await flushView();
  expect(viewText(percent)).toBe('250%');
  expect(plus.props.disabled).toBe(true);
  percent.props.onClick();
  await flushView();
  expect(viewText(percent)).toBe('100%');
  minus.props.onClick();
  const key = (key: string) => pane.props.onKeydown({ key, preventDefault: vi.fn() });
  key('-');
  await flushView();
  expect(viewText(percent)).toBe('50%');
  expect(minus.props.disabled).toBe(true);
  key('+');
  await flushView();
  expect(viewText(percent)).toBe('75%');
  key('0');
  await flushView();
  expect(viewText(percent)).toBe('100%');
  app.unmount();
});

it('cancels the frame, zoom readout and final wheel update on leaving the map', () => {
  vi.useFakeTimers();
  const { app, pane, frames, paint } = mountMap();
  const wheel = { deltaY: 10, deltaMode: 0, clientX: 120, clientY: 210, preventDefault: vi.fn() };
  pane.props.onWheel(wheel);
  paint();
  pane.props.onWheel(wheel);
  expect(frames.size).toBe(1);
  expect(vi.getTimerCount()).toBe(2);
  app.unmount();
  expect(frames.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('coalesces pinch input into one frame and allows dragging after releasing either touch', async () => {
  vi.useFakeTimers();
  const { root, app, pane, frames, paint } = mountMap();
  const first = { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: 120, clientY: 210, target: pane, button: 0 };
  const second = { ...first, pointerId: 8, clientX: 220, isPrimary: false };
  pane.props.onPointerdown(first);
  pane.props.onPointerdown(second);
  pane.props.onPointermove({ ...second, clientX: 260 });
  pane.props.onPointermove({ ...second, clientX: 320 });
  expect(pane.getBoundingClientRect).toHaveBeenCalledOnce();
  expect(frames.size).toBe(1);
  paint();
  await flushView();
  expect(viewText(root)).toContain('200%');
  expect(frames.size).toBe(0);
  pane.props.onPointermove({ ...second, clientX: 330 });
  paint();
  await flushView();
  expect(viewText(root)).toContain('200%');
  vi.advanceTimersByTime(100);
  await flushView();
  expect(viewText(root)).toContain('210%');
  pane.props.onPointermove({ ...second, clientX: 340 });
  pane.props.onPointerup(first);
  pane.props.onPointermove({ ...second, clientX: 280 });
  await flushView();
  expect(pane.props.class).toContain('dragging');
  expect(viewText(root)).toContain('220%');
  expect(vi.getTimerCount()).toBe(0);
  pane.props.onPointercancel(second);
  expect(frames.size).toBe(0);
  const click = { detail: 1, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  pane.props.onClickCapture(click);
  expect(click.stopPropagation).toHaveBeenCalledOnce();
  await flushView();
  expect(pane.props.class).not.toContain('dragging');
  app.unmount();
});

it('maps a tap through the zoom and local SVG offset, ignoring taps outside the map', () => {
  const scene = settlementMap([], [], { x: -30, y: -30, width: 61, height: 61 });
  const cell = { x: -30, y: 1 };
  const pixel = plotCenter(scene.grid, cell);
  const view = { x: pixel.x - 200, y: pixel.y - 150, width: 400, height: 300 };
  const select = vi.fn();
  const { root, app } = mountView(SettlementScene, () => ({
    markers: scene.markers, grid: scene.grid, view, scale: 2, onPlot: select,
  }));
  const svg = findView(root, n => n.props.class === 'terrain')!;
  const [left, top] = svg.props.viewBox.split(' ').map(Number);
  vi.stubGlobal('DOMPoint', class {
    constructor(public x: number, public y: number) {}
    matrixTransform(scale: number) { return { x: left + this.x * scale, y: top + this.y * scale }; }
  });
  const event = { target: { closest: () => null }, currentTarget: { getScreenCTM: () => ({ inverse: () => .5 }) } };
  svg.props.onClick({ ...event, clientX: 400, clientY: 300 });
  svg.props.onClick({ ...event, clientX: 168, clientY: 160 });
  expect(select.mock.calls).toEqual([[cell]]);
  app.unmount();
});

it('keeps stacked SVG markers operable by tap, Enter and Space with a single scene handler', async () => {
  const camp = sample(10, 'Город').map!.items[0];
  const scene = settlementMap([camp, { ...camp, id: 12, label: 'Склад', details: { building_kind: 'warehouse' }, type: 'BUILDING' }]);
  const selected = reactive({ id: camp.id });
  const choose = vi.fn((id: number) => { selected.id = id; });
  const { root, app } = mountView(SettlementScene, () => ({
    markers: scene.markers, view: { x: 0, y: 0, ...scene.area }, scale: .6, selected: selected.id, onChoose: choose,
  }));
  const svg = findView(root, n => n.props.class === 'terrain')!;
  const button = () => findView(svg, n => n.props.role === 'button')!;
  const target = { closest: () => ({ dataset: { targetId: String(button().props['data-target-id']) } }) };
  const preventDefault = vi.fn();
  expect(svg.props.tabindex).toBe('-1');
  expect(button().props['aria-label']).toBe('Стоянка ×2');
  expect(button().props.tabindex).toBe('0');
  svg.props.onClick({ target: { closest: () => null } });
  svg.props.onKeydown({ target, key: 'ArrowRight', preventDefault });
  expect(preventDefault).not.toHaveBeenCalled();
  svg.props.onClick({ target });
  await flushView();
  expect(button().props['aria-label']).toBe('Склад ×2');
  svg.props.onKeydown({ target, key: 'Enter', preventDefault });
  await flushView();
  svg.props.onKeydown({ target, key: ' ', preventDefault, repeat: true });
  svg.props.onKeydown({ target, key: ' ', preventDefault });
  expect(choose.mock.calls).toEqual([[12], [camp.id], [12]]);
  app.unmount();
});

it('keeps SVG positions local on sparse maps and shortens only the visible caption', async () => {
  const camp = sample(10, 'Город').map!.items[0];
  const name = 'Стоянка путешественников у подножия высокой горы';
  const scene = settlementMap([camp, { ...camp, id: 12, label: name, coordinates: { x: 1000000, y: 1 } }]);
  const { x, y } = scene.entries[1].marker;
  const zoom = reactive({ scale: 1 });
  const { root, app } = mountView(SettlementScene, () => ({
    markers: scene.markers, view: { x: x - 150, y: y - 100, width: 300, height: 200 }, scale: zoom.scale, selected: 12,
  }));
  const svg = findView(root, n => n.props.class === 'terrain')!;
  const button = findView(root, n => n.props.role === 'button')!;
  const [left, top] = svg.props.viewBox.split(' ').map(Number);
  expect(Math.abs(left)).toBeLessThan(1728);
  expect(Math.abs(top)).toBeLessThan(1056);
  expect(button.props.transform).toBe(`translate(${left + 150} ${top + 100})`);
  expect(button.props['aria-label']).toBe(name);
  expect(findView(button, n => n.tag === 'text')?.text).toMatch(/…$/);
  expect(findView(root, n => n.props['data-node-id'] === camp.id)).toBeUndefined();
  zoom.scale = .4;
  await flushView();
  expect(findView(button, n => n.tag === 'text')).toBeUndefined();
  expect(button.props['aria-label']).toBe(name);
  app.unmount();
});

it('shares vector icons across real landmarks, with no textures, filters or placeholder objects', async () => {
  const camp = parseWorldNode({ id: 21, parent_id: 1, root_id: 1, type: 'PLOT', status: 'active', visibility: 'public',
    child_count: 0, name: 'У ручья', revision: 1, coordinates: { x: 0, y: 1 }, details: { plot_kind: 'campsite' },
    actions: [], permissions: { manage: false, administer: false, storage: false } });
  const scene = settlementMap([camp,
    { ...camp, id: 22, label: 'Закрытый архив', status: 'archived' },
    { ...camp, id: 23, label: 'Неизвестный участок', coordinates: { x: 1, y: 1 }, details: {} },
    { ...camp, id: 24, label: 'Вторая стоянка', coordinates: { x: 2, y: 1 } },
    { ...camp, id: 25, label: 'Роща', coordinates: { x: 2, y: 2 }, details: { resource_kind: 'forest-plot' } },
  ], [{ x: 0, y: 1, state: 'open' }, { x: 2, y: 1, state: 'open' }, { x: 0, y: 2, state: 'discovered' }],
  { x: 0, y: 1, width: 3, height: 2 });
  const markers = reactive(scene.markers);
  const { root, app } = mountView(SettlementScene, () => ({
    markers, grid: scene.grid, plot: camp.coordinates, view: { x: 0, y: 0, ...scene.area }, scale: 1, selected: camp.id,
  }));
  const items = (tag: string) => {
    const found: unknown[] = [];
    findView(root, n => { if (n.tag === tag) found.push(n); return false; });
    return found;
  };
  expect(root.children.filter(n => n.tag === 'svg')).toHaveLength(1);
  expect(items('button')).toHaveLength(0);
  for (const tag of ['image', 'pattern', 'filter', 'radialGradient']) expect(items(tag)).toHaveLength(0);
  expect(items('use')).toHaveLength(4);
  const plots = findView(root, n => n.props.class === 'plots')!;
  expect(plots.children.filter(n => n.tag === 'path').map(n => n.props.class))
    .toEqual(['closed', 'edges', 'open', 'discovered', 'selected']);
  const icon = (id: number) => {
    const marker = findView(root, n => n.props['data-node-id'] === id)!;
    return findView(marker, n => n.tag === 'use')?.props.href;
  };
  expect(icon(21)).toBe(icon(24));
  expect(scene.entries.map(e => e.icon)).toEqual(['tent', 'seedling', 'tent', 'tree']);
  for (const { node, icon: name } of scene.entries) {
    const ref = icon(node.id);
    expect(ref).toMatch(/^#/);
    const definition = findView(root, n => n.props.id === ref.slice(1))!;
    expect(findView(definition, n => n.props.icon === name)).toBeDefined();
  }
  expect(viewText(root)).toContain('У ручья');
  expect(viewText(root)).toContain('Неизвестный участок');
  expect(viewText(root)).not.toContain('Закрытый архив');
  markers.clear();
  await flushView();
  expect(findView(root, n => n.props.role === 'button')).toBeUndefined();
  expect(items('use')).toHaveLength(0);
  expect(items('image')).toHaveLength(0);
  app.unmount();
});
