import { reactive } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import SettlementWorld from '../src/components/pages/demo/SettlementWorld.vue';
import SettlementScene from '../src/components/pages/demo/SettlementScene.vue';
import { settlementMap } from '../src/entities/demo/settlement';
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

it('cancels the scheduled frame and final wheel update on leaving the map', () => {
  vi.useFakeTimers();
  const { app, pane, frames } = mountMap();
  const wheel = { deltaY: 10, deltaMode: 0, clientX: 120, clientY: 210, preventDefault: vi.fn() };
  pane.props.onWheel(wheel);
  pane.props.onWheel(wheel);
  expect(frames.size).toBe(1);
  expect(vi.getTimerCount()).toBe(1);
  app.unmount();
  expect(frames.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('coalesces pinch input into one frame and allows dragging after releasing either touch', async () => {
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
  pane.props.onPointerup(first);
  pane.props.onPointermove({ ...second, clientX: 280 });
  await flushView();
  expect(pane.props.class).toContain('dragging');
  expect(viewText(root)).toContain('200%');
  pane.props.onPointercancel(second);
  expect(frames.size).toBe(0);
  const click = { detail: 1, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  pane.props.onClickCapture(click);
  expect(click.stopPropagation).toHaveBeenCalledOnce();
  await flushView();
  expect(pane.props.class).not.toContain('dragging');
  app.unmount();
});

it('keeps continuous soil under real landmarks and when the map is empty', async () => {
  const camp = parseWorldNode({ id: 21, parent_id: 1, root_id: 1, type: 'PLOT', status: 'active', visibility: 'public',
    child_count: 0, name: 'У ручья', revision: 1, coordinates: { x: 0, y: 1 }, details: { plot_kind: 'campsite' },
    actions: [], permissions: { manage: false, administer: false, storage: false } });
  const scene = settlementMap([camp,
    { ...camp, id: 22, label: 'Закрытый архив', status: 'archived' },
    { ...camp, id: 23, label: 'Неизвестный участок', coordinates: { x: 1, y: 1 }, details: {} },
  ], [{ x: 2, y: 1, state: 'open' }]);
  const markers = reactive(scene.markers);
  const { root, app } = mountView(SettlementScene, () => ({
    markers, view: { x: 0, y: 0, ...scene.area }, selected: camp.id,
  }));
  const items = (tag: string) => {
    const found: unknown[] = [];
    findView(root, n => { if (n.tag === tag) found.push(n); return false; });
    return found;
  };
  expect(items('button')).toHaveLength(2);
  expect(items('pattern')).toHaveLength(1);
  expect(items('image')).toHaveLength(1); // shared soil texture
  const art = () => findView(root, n => n.props.class === 'art');
  expect(art()?.props.style.backgroundImage).toContain('settlement');
  expect(art()?.props.style.backgroundPosition).toBeDefined();
  expect(viewText(root)).toContain('У ручья');
  expect(viewText(root)).toContain('Неизвестный участок');
  expect(viewText(root)).not.toContain('Закрытый архив');
  markers.clear();
  await flushView();
  expect(items('button')).toHaveLength(0);
  expect(art()).toBeUndefined();
  expect(items('image')).toHaveLength(1);
  expect(items('rect')).toHaveLength(1);
  expect(findView(root, n => n.props.id === 'soil-patch')).toBeDefined();
  app.unmount();
});
