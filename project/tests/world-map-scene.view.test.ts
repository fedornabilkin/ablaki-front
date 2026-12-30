import { effectScope, reactive } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import WorldMapScene from '../src/components/pages/world/WorldMapScene.vue';
import { useLandscapeLoader } from '../src/components/pages/world/paintLandscape';
import { plotCenter, buildMapScene, sceneIcon } from '../src/entities/world/mapScene';
import { parseWorldNode } from '../src/services/api/world';
import { atlasSpace, blend, type CameraFrame } from '../src/entities/world/atlasSpace';
import PanMap from '../src/components/pages/world/PanMap.vue';
import WorldRim from '../src/components/pages/world/WorldRim.vue';

clientView(WorldMapScene, 'components/pages/world/WorldMapScene.vue');
clientView(PanMap, 'components/pages/world/PanMap.vue');
clientView(WorldRim, 'components/pages/world/WorldRim.vue');

const camp = parseWorldNode({ id: 11, parent_id: 1, root_id: 1, type: 'PLOT', status: 'active', visibility: 'public',
  child_count: 2, name: 'Стоянка', revision: 1, coordinates: { x: 0, y: 1 }, details: {},
  actions: [], permissions: { manage: false, administer: false, storage: false } });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mountMap(extra = {}) {
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  function paint(now = 16) {
    const callbacks = Array.from(frames.values());
    frames.clear();
    callbacks.forEach(cb => cb(now));
  }
  const { root, app } = mountView(PanMap, () => ({
    label: 'Карта', area: { width: 1300, height: 900 }, focus: { x: 450, y: 360 }, ...extra,
  }));
  const pane = findView(root, n => n.props.class?.includes('pan-map'))!;
  pane.getBoundingClientRect = vi.fn(() => ({ left: 10, top: 20, width: 500, height: 400 }));
  return { root, app, pane, frames, paint };
}

it('uses a touch hold for a rectangle, leaving quick taps, pans and pinches alone', () => {
  vi.useFakeTimers();
  const range = vi.fn(), preview = vi.fn();
  const { root, app } = mountView(PanMap, () => ({
    label: 'Карта', area: { width: 1300, height: 900 }, focus: { x: 450, y: 360 }, onRange: range, onPreview: preview,
  }));
  const pane = findView(root, n => n.props.class?.includes('pan-map'))!;
  pane.getBoundingClientRect = vi.fn(() => ({ left: 0, top: 0, width: 500, height: 400 }));
  const start = { pointerId: 7, isPrimary: true, clientX: 120, clientY: 210, target: pane, button: 0, pointerType: 'touch' };
  const end = { ...start, clientX: 215, clientY: 263, type: 'pointerup' };
  pane.props.onPointerdown(start);
  pane.props.onPointerup(end);
  vi.advanceTimersByTime(600);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  pane.props.onPointerdown(start);
  pane.props.onPointermove(end);
  vi.advanceTimersByTime(600);
  pane.props.onPointerup(end);
  expect(preview).not.toHaveBeenCalled();
  expect(range).not.toHaveBeenCalled();
  pane.props.onPointerdown(start);
  vi.advanceTimersByTime(600);
  expect(preview).toHaveBeenCalledOnce();
  pane.props.onPointermove(end);
  pane.props.onPointerup(end);
  expect(range).toHaveBeenCalledOnce();
  preview.mockClear();
  pane.props.onPointerdown(start);
  pane.props.onPointerdown({ ...end, pointerId: 8, isPrimary: false });
  vi.advanceTimersByTime(600);
  expect(preview).not.toHaveBeenCalled();
  app.unmount();
});

it('draws a selection with Shift and cancels the frame when a second finger starts zooming', () => {
  const range = vi.fn(), preview = vi.fn();
  const { root, app } = mountView(PanMap, () => ({
    label: 'Карта', area: { width: 1300, height: 900 }, focus: { x: 450, y: 360 }, onRange: range, onPreview: preview,
  }));
  const pane = findView(root, n => n.props.class?.includes('pan-map'))!;
  pane.getBoundingClientRect = vi.fn(() => ({ left: 10, top: 20, width: 500, height: 400 }));
  const start = { pointerId: 7, isPrimary: true, clientX: 120, clientY: 210, target: pane, button: 0, pointerType: 'touch', shiftKey: true };
  const end = { ...start, clientX: 215, clientY: 263 };
  pane.props.onPointerdown(start);
  pane.props.onPointermove(end);
  expect(preview).toHaveBeenCalledOnce();
  pane.props.onPointerdown({ ...start, pointerId: 8, isPrimary: false });
  pane.props.onPointerup({ ...end, type: 'pointerup' });
  pane.props.onPointerup({ ...end, pointerId: 8, type: 'pointerup' });
  expect(preview).toHaveBeenLastCalledWith();
  expect(range).not.toHaveBeenCalled();
  pane.props.onPointerdown(start);
  pane.props.onPointermove(end);
  pane.props.onPointerup({ ...end, type: 'pointerup' });
  expect(range).toHaveBeenCalledOnce();
  app.unmount();
});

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

it.each(['map', 'tools'])('cancels overlapping map and toolbar touches starting on %s', first => {
  vi.useFakeTimers();
  const pan = vi.fn(), preview = vi.fn(), range = vi.fn(), magnify = vi.fn();
  const { root, pane, app } = mountMap({ onPan: pan, onPreview: preview, onRange: range, onMagnify: magnify });
  const tools = findView(root, n => n.props.class === 'map-tools')!;
  const map = { pointerId: 1, pointerType: 'touch', button: 0, isPrimary: first === 'map', target: pane, clientX: 123, clientY: 130 };
  const button = { ...map, target: tools, pointerId: 2, isPrimary: !map.isPrimary, clientY: 280 };
  if (map.isPrimary) pane.props.onPointerdown(map);
  tools.props.onPointerdown(button);
  if (!map.isPrimary) pane.props.onPointerdown(map);
  vi.advanceTimersByTime(500);
  pane.props.onPointermove({ ...map, clientY: 160 });
  tools.props.onPointerup(button);
  pane.props.onPointermove({ ...map, clientY: -10 });
  pane.props.onPointerup({ ...map, type: 'pointerup' });
  expect(pan).not.toHaveBeenCalled();
  expect(preview).not.toHaveBeenCalled();
  expect(range).not.toHaveBeenCalled();
  expect(magnify).not.toHaveBeenCalled();
  const click = { detail: 1, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  tools.props.onClickCapture(click);
  pane.props.onClickCapture(click);
  expect(click.stopPropagation).toHaveBeenCalledTimes(2);
  tools.props.onClickCapture({ ...click, detail: 0 });
  tools.props.onPointerdown({ ...button, isPrimary: true });
  tools.props.onPointerup(button);
  tools.props.onClickCapture(click);
  expect(click.stopPropagation).toHaveBeenCalledTimes(2);
  app.unmount();
});

it.each(['onPointercancel', 'onLostpointercapture'])('clears toolbar contact via %s before a new pinch', finish => {
  const hover = vi.fn();
  const { root, pane, app } = mountMap({ onHover: hover });
  const tools = findView(root, n => n.props.class === 'map-tools')!;
  const contact = { pointerType: 'touch', button: 0, isPrimary: true, pointerId: 7, target: tools, clientX: 80, clientY: 180 };
  tools.props.onPointerdown(contact);
  tools.props[finish](contact);
  pane.props.onPointerdown({ ...contact, pointerId: 8, target: pane });
  pane.props.onPointerdown({ ...contact, pointerId: 9, isPrimary: false, target: pane, clientX: 150 });
  expect(hover).toHaveBeenCalledOnce();
  app.unmount();
});

it.each(['wheel', 'pinch'])('anchors %s to the rendered atlas even at fractional pane sizes', gesture => {
  let resize!: () => void;
  vi.stubGlobal('ResizeObserver', class {
    constructor(fn: () => void) { resize = fn; }
    observe() {}
    disconnect() {}
  });
  const map = { x: -2, y: -2, width: 5, height: 5 };
  const world = { ...camp, id: 1, type: 'WORLD' as const, map };
  const space = atlasSpace([world, { ...camp, map }])!;
  let frame!: CameraFrame;
  const { pane, paint, app } = mountMap({ space, onViewport: (next: CameraFrame) => { frame = next; } });
  const rect = { left: 10.5, top: 20.25, width: 298.8125, height: 304.375 };
  Object.assign(pane, { clientWidth: 299, clientHeight: 304, getBoundingClientRect: () => rect });
  resize();
  const x = 180, y = 194, dx = gesture === 'pinch' ? 12 : 0;
  if (gesture === 'wheel') {
    pane.props.onWheel({ clientX: x, clientY: y, deltaY: -300, deltaMode: 0, preventDefault() {} });
  } else {
    const touch = (id: number, clientX: number) => ({
      pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX, clientY: y, target: pane, button: 0,
    });
    pane.props.onPointerdown(touch(1, x - 15));
    pane.props.onPointerdown(touch(2, x + 15));
    pane.props.onPointermove(touch(1, x + dx - 75));
    pane.props.onPointermove(touch(2, x + dx + 75));
  }
  paint(performance.now() + 200);
  expect(blend(space, frame.zoom).active).toBe(space.entry + 1);
  const targetX = 450 + x - rect.left - rect.width / 2;
  const targetY = 360 + y - rect.top - rect.height / 2;
  expect((targetX - frame.view.x) * frame.zoom).toBeCloseTo(x + dx - rect.left, 6);
  expect((targetY - frame.view.y) * frame.zoom).toBeCloseTo(y - rect.top, 6);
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
  const scene = buildMapScene([], [], { x: -30, y: -30, width: 61, height: 61 });
  const cell = { x: -30, y: 1 };
  const pixel = plotCenter(scene.grid, cell);
  const view = { x: pixel.x - 200, y: pixel.y - 150, width: 400, height: 300 };
  const select = vi.fn();
  const { root, app } = mountView(WorldMapScene, () => ({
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
  expect(select.mock.calls).toEqual([[cell, 'tap']]);
  app.unmount();
});

it('keeps stacked SVG markers operable by tap, Enter and Space with a single scene handler', async () => {
  const scene = buildMapScene([camp, { ...camp, id: 12, label: 'Склад', details: { building_kind: 'warehouse' }, type: 'BUILDING' }]);
  const selected = reactive({ id: camp.id });
  const choose = vi.fn((id: number) => { selected.id = id; });
  const { root, app } = mountView(WorldMapScene, () => ({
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
  expect(choose.mock.calls).toEqual([[12, 'tap'], [camp.id, 'tap'], [12, 'tap']]);
  app.unmount();
});

it('keeps SVG positions local on sparse maps and shortens only the visible caption', async () => {
  const name = 'Стоянка путешественников у подножия высокой горы';
  const scene = buildMapScene([camp, { ...camp, id: 12, label: name, coordinates: { x: 1000000, y: 1 } }]);
  const { x, y } = scene.entries[1].marker;
  const zoom = reactive({ scale: 1 });
  const { root, app } = mountView(WorldMapScene, () => ({
    markers: scene.markers, view: { x: x - 150, y: y - 100, width: 300, height: 200 }, scale: zoom.scale, selected: 12,
  }));
  const svg = findView(root, n => n.props.class === 'terrain')!;
  const button = findView(root, n => n.props.role === 'button')!;
  const [left, top] = svg.props.viewBox.split(' ').map(Number);
  expect(Math.abs(left)).toBeLessThan(1728);
  expect(Math.abs(top)).toBeLessThan(1056);
  expect(button.props.transform).toBe(`translate(${left + 150} ${top + 100})`);
  expect(button.props['aria-label']).toBe(name);
  expect(findView(root, n => n.props.class === 'overlay' && n.props.transform === button.props.transform)?.children.some(n => n.tag === 'text' && n.text?.endsWith('…'))).toBe(true);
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
  const scene = buildMapScene([camp,
    { ...camp, id: 22, label: 'Закрытый архив', status: 'archived' },
    { ...camp, id: 23, label: 'Неизвестный участок', coordinates: { x: 1, y: 1 }, details: {} },
    { ...camp, id: 24, label: 'Вторая стоянка', coordinates: { x: 2, y: 1 } },
    { ...camp, id: 25, label: 'Роща', coordinates: { x: 2, y: 2 }, details: { resource_kind: 'forest-plot' } },
  ], [{ x: 0, y: 1, state: 'open' }, { x: 2, y: 1, state: 'open' }, { x: 0, y: 2, state: 'discovered' }],
  { x: 0, y: 1, width: 3, height: 2 });
  const markers = reactive(scene.markers);
  const { root, app } = mountView(WorldMapScene, () => ({
    markers, grid: scene.grid, selection: [camp.coordinates], view: { x: 0, y: 0, ...scene.area }, scale: 1, selected: camp.id,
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
  expect(scene.entries.map(e => sceneIcon(e.node))).toEqual(['tent', 'seedling', 'tent', 'tree']);
  for (const { node } of scene.entries) {
    const ref = icon(node.id);
    expect(ref).toMatch(/^#/);
    const definition = findView(root, n => n.props.id === ref.slice(1))!;
    expect(findView(definition, n => n.props.icon === sceneIcon(node))).toBeDefined();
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

it('previews pinch targets while moving and commits a single level on release', () => {
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const magnify = vi.fn(), hover = vi.fn();
  const { root, app } = mountView(PanMap, () => ({
    label: 'Атлас', area: { width: 1200, height: 800 }, focus: { x: 500, y: 400 },
    single: true, onMagnify: magnify, onHover: hover,
  }));
  const pane = findView(root, n => n.props.class?.includes('pan-map'))!;
  pane.getBoundingClientRect = vi.fn(() => ({ left: 0, top: 0, width: 500, height: 400 }));
  const touch = (pointerId: number, clientX: number) => ({
    pointerId, clientX, clientY: 210, target: pane, button: 0, pointerType: 'touch', isPrimary: pointerId === 1,
  });
  pane.props.onPointerdown(touch(1, 200));
  pane.props.onPointerdown(touch(2, 300));
  expect(hover).toHaveBeenCalledOnce();
  pane.props.onPointermove(touch(1, 145));
  pane.props.onPointermove(touch(2, 355));
  expect(magnify.mock.calls.map(args => args[4])).toEqual([true, true]);
  pane.props.onPointerup({ ...touch(1, 145), type: 'pointerup' });
  pane.props.onPointerup({ ...touch(2, 355), type: 'pointerup' });
  expect(magnify.mock.calls.map(args => args[4])).toEqual([true, true, false]);
  expect(magnify).toHaveBeenLastCalledWith(2.1, { x: .5, y: .525 }, expect.anything(), 1, false);
  app.unmount();
});

it('paints only the atlas, preserves the fallback for failed loads and keeps decor out of the hit area', async () => {
  const parent = { ...camp, details: { plot_kind: 'campsite' } };
  const child = { ...camp, type: 'BUILDING' as const, id: 12, parent_id: camp.id, details: { map_kind: 'workshop' } };
  const bounds = { x: 0, y: 1, width: 2, height: 1 };
  const scene = buildMapScene([child], [{ x: 0, y: 1, state: 'open' }, { x: 1, y: 1, state: 'closed' }], bounds);
  const board = { node: parent, map: { items: [child] }, occupied: () => true, equipment: () => undefined };
  const mode = reactive({ overview: false });
  const { root, app } = mountView(WorldMapScene, () => ({
    ...mode, board, markers: scene.markers, grid: scene.grid, view: { x: 0, y: 0, ...scene.area }, scale: .25, selected: child.id,
  }));
  const marker = () => findView(root, n => n.props['data-node-id'] === child.id)!;
  const sprite = () => findView(marker(), n => n.props.class === 'sprite');
  const sheet = (name: string) => findView(root, n => n.tag === 'image' && n.props.id?.endsWith('-' + name));
  expect(sheet('buildings')).toBeUndefined();
  expect(marker().props['data-stage']).toBeUndefined();
  mode.overview = true;
  await flushView();
  expect(marker().props['aria-label']).toContain('Построена');
  expect(marker().props['data-stage']).toBe('built');
  expect(sprite()).toBeUndefined();
  sheet('buildings')!.props.onLoad();
  sheet('woodland')!.props.onLoad();
  await flushView();
  expect(sprite()?.props['pointer-events']).toBe('none');
  const decor = findView(root, n => n.props.class === 'dressing')!;
  expect(decor.props['pointer-events']).toBe('none');
  expect(decor.children.filter(n => n.tag === 'svg')).toHaveLength(1);
  expect(findView(decor, n => !!n.props['data-node-id'])).toBeUndefined();
  sheet('buildings')!.props.onError();
  await flushView();
  expect(sprite()).toBeUndefined();
  expect(findView(marker(), n => n.tag === 'use')).toBeDefined();
  app.unmount();
});

it('keeps the purchase hint without drawing a coin in the atlas', async () => {
  const bounds = { x: 0, y: 0, width: 2, height: 1 };
  const scene = buildMapScene([], [{ x: 0, y: 0, state: 'discovered' }, { x: 1, y: 0, state: 'open' }], bounds);
  const board = { node: camp, map: { items: [] }, occupied: () => false, equipment: () => undefined, cellPrice: () => '10' };
  const mode = reactive({ overview: false });
  const { root, app } = mountView(WorldMapScene, () => ({
    ...mode, board, markers: scene.markers, grid: scene.grid, view: { x: 0, y: 0, ...scene.area }, scale: .5,
  }));
  const coin = () => findView(root, n => n.props.class === 'purchase');
  expect(coin()).toBeUndefined();
  mode.overview = true;
  await flushView();
  expect(coin()).toBeUndefined();
  expect(findView(root, n => n.props['aria-label'] === 'К покупке')).toBeDefined();
  app.unmount();
});

it.each([
  [[0, 0], [2, 0], [2, 1], [0, 1]],
  [[-1, 0], [1, 0], [1, 1], [0, 1], [0, 2], [-1, 2]],
].map(vertices => ({ vertices })))('outlines one atlas workshop across its whole footprint $vertices', async ({ vertices }) => {
  const footprint = vertices.map(([x, y]) => ({ x, y }));
  const child = { ...camp, id: 74, parent_id: camp.id, type: 'BUILDING' as const, coordinates: footprint[0],
    footprint, details: { map_kind: 'workshop' }, status: 'paused' as const };
  const scene = buildMapScene([child], [], { x: -2, y: -2, width: 5, height: 5 });
  const board = { node: camp, map: { items: [child] }, occupied: () => true, equipment: () => undefined };
  const state = reactive({ overview: true, scale: .4, selected: child.id, selection: [child.coordinates] });
  const { root, app } = mountView(WorldMapScene, () => ({
    ...state, board, markers: scene.markers, grid: scene.grid, view: { x: 0, y: 0, ...scene.area },
  }));
  const outline = () => findView(root, n => n.tag === 'polygon' && n.props['data-node-id'] === child.id)!;
  const cell = () => findView(root, n => n.tag === 'path' && n.props.class === 'selected');
  const points = footprint.map(p => {
    const { x, y } = plotCenter(scene.grid, { x: p.x - .5, y: p.y - .5 });
    return x + ',' + y;
  }).join(' ');
  findView(root, n => n.tag === 'image' && n.props.id.endsWith('-frames'))!.props.onLoad();
  await flushView();
  const marker = findView(root, n => n.tag === 'g' && n.props['data-node-id'] === child.id)!;
  expect(marker.children.filter(n => n.props.class === 'sprite')).toHaveLength(1);
  expect(outline().props.points).toBe(points);
  expect(outline().props.class).toContain('selected');
  expect(outline().props['data-target-id']).toBe(child.id);
  const top = findView(root, n => n.props.class === 'selection-outline');
  expect(top?.props.points).toBe(points);
  expect(top?.props['pointer-events']).toBe('none');
  expect(top?.props['data-node-id']).toBeUndefined();
  expect(cell()).toBeUndefined();
  state.scale = .8;
  state.selection = [{ x: child.coordinates.x + 1, y: child.coordinates.y }];
  await flushView();
  expect(outline().props.class).toContain('selected');
  expect(outline().props.points).toBe(points);
  expect(cell()).toBeUndefined();
  state.overview = false;
  await flushView();
  expect(outline().props.class).not.toContain('selected');
  expect(cell()).toBeDefined();
  state.overview = true;
  state.selected = 0;
  state.selection = [{ x: 2, y: 2 }];
  await flushView();
  expect(outline().props.class).not.toContain('selected');
  expect(cell()).toBeDefined();
  app.unmount();
});

it('separates occupied and unavailable plots on the active atlas tile only while previewing', async () => {
  const bounds = { x: 10, y: 0, width: 5, height: 1 };
  const scene = buildMapScene([], [
    { x: 10, y: 0, state: 'open' }, { x: 11, y: 0, state: 'open' }, { x: 12, y: 0, state: 'discovered' },
    { x: 14, y: 0, state: 'open' },
  ], bounds);
  const board = { node: camp, map: { items: [] }, tiles: [{ node: camp, bounds: { ...bounds, width: 4 }, offset: { x: 12, y: 0 } }],
    occupied: (p: { x: number }) => p.x === 11 || p.x === 14, equipment: () => undefined,
    cellPrice: () => '', canExploreCell: () => false, placementPreview: true };
  const state = reactive({ overview: true, selection: [{ x: 10, y: 0 }] });
  const { root, app } = mountView(WorldMapScene, () => ({
    ...state, board, markers: scene.markers, grid: scene.grid, view: { x: 0, y: 0, ...scene.area }, scale: .5,
  }));
  const path = (name: string) => findView(root, n => n.tag === 'path' && n.props.class?.includes(name))?.props.d;
  expect(path('candidate').match(/M/g)).toHaveLength(1);
  expect(path('taken').match(/M/g)).toHaveLength(1);
  expect(path('blocked').match(/M/g)).toHaveLength(2);
  state.selection = [];
  await flushView();
  expect(path('taken')).toBeUndefined();
  state.selection = [{ x: 14, y: 0 }];
  await flushView();
  expect(path('candidate')).toBeUndefined();
  state.selection = [{ x: 10, y: 0 }];
  state.overview = false;
  await flushView();
  expect(path('blocked')).toBeUndefined();
  app.unmount();
});

function failedImageReads() {
  const reads: string[] = [];
  vi.stubGlobal('Image', class {
    src = '';
    async decode() {
      reads.push(this.src.split('/').at(-1)!.split('.')[0]);
      throw new Error('offline');
    }
  });
  return reads;
}

it.each([
  [0, ['biomes', 'realms']], [1, ['biomes', 'realms']], [2, ['biomes', 'realms']],
  [3, ['biomes', 'forest-edge']], [4, ['biomes', 'forest-edge']], [5, ['biomes', 'forest-edge']],
  [6, ['biomes']],
] as const)('decodes only the background sheets for atlas depth %i and keeps controls on failure', async (depth, expected) => {
  const reads = failedImageReads();
  const bounds = { x: 0, y: 0, width: 5, height: 5 };
  const scene = buildMapScene([camp], [], bounds);
  const board = { node: camp, map: { items: [camp] }, occupied: () => true, equipment: () => undefined };
  const { root, app } = mountView(WorldMapScene, () => ({
    overview: true, depth, board, markers: scene.markers, grid: scene.grid, view: { x: 0, y: 0, ...scene.area }, scale: .3,
  }));
  await flushView();
  const marker = findView(root, n => n.props['data-node-id'] === camp.id);
  app.unmount();
  expect(reads).toEqual(expected);
  expect(marker?.props.role).toBe('button');
  expect(marker?.props.tabindex).toBeDefined();
});

it('shares in-flight textures between fading layers and allows retry after a failed decode', async () => {
  const reads = failedImageReads();
  const scope = effectScope();
  try {
    const load = scope.run(useLandscapeLoader)!;
    const result = await Promise.allSettled([load('sky'), load('plants'), load('both')]);
    expect(result.map(r => r.status)).toEqual(['rejected', 'rejected', 'rejected']);
    expect(reads).toEqual(['biomes', 'realms', 'forest-edge']);
    await expect(load('plants')).rejects.toThrow('offline');
    expect(reads.slice(3)).toEqual(['biomes', 'forest-edge']);
  } finally { scope.stop(); }
});

it('updates the deferred sheets when a city joins a region at the same depth', async () => {
  const reads = failedImageReads();
  const bounds = { x: 0, y: 0, width: 5, height: 5 };
  const scene = buildMapScene([], [], bounds);
  const state = reactive({ types: ['SETTLEMENT'] });
  const { app } = mountView(WorldMapScene, () => ({
    overview: true, depth: 2, markers: scene.markers, grid: scene.grid, view: { x: 0, y: 0, ...scene.area }, scale: .3,
    board: { node: camp, map: { items: [] }, equipment: () => undefined, occupied: () => true,
      tiles: state.types.map(type => ({ node: { ...camp, type }, bounds, offset: { x: 0, y: 0 }, map: { items: [] } })) },
  }));
  try {
    await flushView();
    expect(reads).toEqual(['biomes', 'forest-edge']);
    state.types.push('REGION');
    await flushView();
    expect(reads.slice(2)).toEqual(['biomes', 'realms', 'forest-edge']);
  } finally { app.unmount(); }
});

it.each([
  [3, 'PLOT', { plot_kind: 'campsite' }, 180],
  [4, 'PLOT', { map_kind: 'camp' }, 180],
  [4, 'BUILDING', { map_kind: 'forge' }, 148],
  [5, 'BUILDING', { map_kind: 'forge' }, 148],
] as const)('sizes the sprite inside %i %s %j by its actual parent', async (depth, type, details, width) => {
  const node = { ...camp, type, details }, bounds = { x: -2, y: -2, width: 5, height: 5 };
  const child = { ...camp, type: 'BUILDING' as const, id: 82, parent_id: node.id, details: { map_kind: 'forge' } };
  const map = { items: [child] }, scene = buildMapScene(map.items, [], bounds);
  const board = { node, map, tiles: [{ node, map, bounds, offset: { x: 0, y: 0 } }],
    occupied: () => true, equipment: () => undefined };
  const { root, app } = mountView(WorldMapScene, () => ({
    overview: true, depth, board, markers: scene.markers, grid: scene.grid, view: { x: 0, y: 0, ...scene.area }, scale: .4,
  }));
  try {
    findView(root, n => n.tag === 'image' && n.props.id.endsWith('-buildings'))!.props.onLoad();
    await flushView();
    expect(findView(root, n => n.props.class === 'sprite')?.props.width).toBe(width);
  } finally { app.unmount(); }
});

it.each([false, true])('keeps the rear building selectable through a roof (reversed=%s)', async reversed => {
  const node = { ...camp, details: { plot_kind: 'campsite' } };
  const bounds = { x: -2, y: -2, width: 5, height: 5 };
  const rear = { ...camp, id: 30, parent_id: node.id, label: 'Кузница', type: 'BUILDING' as const,
    coordinates: { x: -1, y: 0 }, details: { map_kind: 'forge' } };
  const front = { ...rear, id: 31, label: 'Мастерская', coordinates: { x: 0, y: 0 }, details: { map_kind: 'workshop' } };
  const map = { items: reversed ? [rear, front] : [front, rear] };
  const scene = buildMapScene(map.items, [], bounds);
  const board = { node, map, tiles: [{ node, map, bounds, offset: { x: 0, y: 0 } }], occupied: () => true,
    equipment: ({ x, y }: { x: number; y: number }) => x === 1 && y === 1 ? { name: 'Ящик' } : undefined };
  const choose = vi.fn();
  const { root, app } = mountView(WorldMapScene, () => ({
    overview: true, depth: 4, board, markers: scene.markers, grid: scene.grid, scale: .5, onChoose: choose,
    selected: rear.id, selection: [rear.coordinates], view: { x: 0, y: 0, ...scene.area },
  }));
  try {
    findView(root, n => n.tag === 'image' && n.props.id.endsWith('-buildings'))!.props.onLoad();
    await flushView();
    const svg = findView(root, n => n.props.class === 'terrain')!;
    const markers = svg.children.filter(n => n.props.role === 'button');
    expect(markers.map(n => n.props['data-node-id'])).toEqual([30, 31]);
    const plots = findView(svg, n => n.props.class?.includes('plots'))!;
    const icons = findView(svg, n => n.props.class === 'labels')!;
    expect(findView(icons, n => n.props['aria-label'] === 'Ящик')).toBeDefined();
    expect(svg.children.indexOf(icons)).toBeGreaterThan(svg.children.indexOf(markers[1]));
    expect(icons.props['pointer-events']).toBe('none');
    expect(svg.children.indexOf(plots)).toBeLessThan(svg.children.indexOf(markers[0]));
    for (const n of markers) {
      expect(n.props.tabindex).toBe('0');
      expect(findView(n, c => c.props.class === 'sprite')?.props['pointer-events']).toBe('none');
      expect(findView(n, c => c.props.class === 'sprite-hit')?.props.fill).toBe('transparent');
    }
    svg.props.onFocusin({ target: { matches: () => true, dataset: { nodeId: '30' } } });
    await flushView();
    const labels = findView(svg, n => n.props.class?.includes('sprite-label'))!.parent!;
    expect(svg.children.indexOf(labels)).toBeGreaterThan(svg.children.indexOf(markers[1]));
    expect(labels.props['pointer-events']).toBe('none');
    const target = { closest: () => ({ dataset: { targetId: '30' } }), matches: () => true, dataset: { nodeId: '30' } };
    svg.props.onClick({ target });
    svg.props.onKeydown({ target, key: ' ', preventDefault: vi.fn() });
    expect(choose.mock.calls).toEqual([[30, 'tap'], [30, 'tap']]);
    svg.props.onFocusin({ target });
    await flushView();
    const outline = findView(svg, n => n.props.class === 'selection-outline')!;
    expect(outline?.props.d).toBe(findView(plots, n => n.props.class === 'selected')?.props.d);
    expect(outline.parent).toBe(plots);
    expect(svg.children.indexOf(plots)).toBeLessThan(svg.children.indexOf(markers[0]));
    expect(svg.children.findLastIndex(n => n.props.class === 'overlay')).toBeGreaterThan(svg.children.indexOf(markers[1]));
    expect(outline.props['pointer-events']).toBe('none');
    const focus = findView(svg, n => n.props.class === 'focus-outline')!;
    expect(focus.props.transform).toBe(markers[0].props.transform);
    expect(focus.props['pointer-events']).toBe('none');
    expect(svg.children.indexOf(focus)).toBeGreaterThan(svg.children.indexOf(plots));
    svg.props.onFocusout();
    await flushView();
    expect(findView(svg, n => n.props.class === 'focus-outline')).toBeUndefined();
  } finally { app.unmount(); }
});

it('opens only a repeated tap on the same atlas object, even when the browser reports a double click', async () => {
  const other = { ...camp, id: 12, coordinates: { x: 0, y: 0 } };
  const map = { items: [camp, other] }, scene = buildMapScene(map.items);
  const openNode = vi.fn(), choose = vi.fn();
  const { root, app } = mountView(WorldMapScene, () => ({
    overview: true, board: { node: camp, map, openNode }, markers: scene.markers,
    view: { x: 0, y: 0, ...scene.area }, scale: .25, onChoose: choose,
  }));
  try {
    const svg = findView(root, n => n.props.class === 'terrain')!;
    const tap = (id: number, detail: number) => {
      const target = { closest: () => ({ dataset: { nodeId: String(id), targetId: String(id) } }) };
      svg.props.onClick({ target, type: 'click', detail });
      if (detail === 2) svg.props.onDblclick({ target, type: 'dblclick', detail });
    };
    tap(camp.id, 1);
    tap(other.id, 2);
    expect(choose.mock.calls).toEqual([[camp.id, 'tap'], [other.id, 'tap']]);
    expect(openNode).not.toHaveBeenCalled();
    tap(other.id, 1);
    tap(other.id, 2);
    expect(openNode).toHaveBeenCalledExactlyOnceWith(other);
  } finally { app.unmount(); }
});

it('stops tools at the server deadline even when the map stays open or is zoomed again', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  const child = parseWorldNode({ ...camp, type: 'BUILDING', id: 32, parent_id: camp.id,
    details: { building_kind: 'workshop-building', repair_active: true, work_live_seconds: 2 } });
  const scene = buildMapScene([child], [], { x: 0, y: 1, width: 1, height: 1 });
  const board = { node: camp, map: { items: [child] }, occupied: () => true, equipment: () => undefined };
  const zoom = reactive({ scale: 1 });
  const { root, app } = mountView(WorldMapScene, () => ({
    ...zoom, overview: true, board, markers: scene.markers, grid: scene.grid, view: { x: 0, y: 0, ...scene.area },
  }));
  const tool = () => findView(root, n => n.props['data-work-id'] === child.id);
  try {
    expect(tool()?.props['pointer-events']).toBe('none');
    await vi.advanceTimersByTimeAsync(1999);
    expect(tool()).toBeDefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(tool()).toBeUndefined();
    zoom.scale = 1.4;
    await vi.advanceTimersByTimeAsync(1);
    expect(tool()).toBeUndefined();
  } finally { app.unmount(); }
});

it('marks the character only inside a normal visible caption, including a selected object', async () => {
  const node = { ...camp, id: 1 };
  const scene = buildMapScene([camp]);
  const state = reactive({ scale: .12, selected: undefined as number | undefined, mark: camp.id as number | undefined });
  const board = { node, map: { items: [camp] }, occupied: () => true, equipment: () => undefined };
  const { root, app } = mountView(WorldMapScene, () => ({
    overview: true, board: { ...board, locationId: camp.id, playerMark: state.mark },
    markers: scene.markers, grid: scene.grid, view: { x: 0, y: 0, ...scene.area }, scale: state.scale, selected: state.selected,
  }));
  const pin = () => findView(root, n => n.props.class === 'player-location');
  const label = () => findView(root, n => n.props.class?.includes('sprite-label'));
  try {
    expect(label()).toBeUndefined();
    expect(findView(root, n => n.props.class === 'player-point' || n.props.class === 'here')).toBeUndefined();
    state.selected = camp.id; await flushView();
    expect(pin()?.parent).toBe(label());
    expect(pin()?.props.color).toBe('#ff8a14');
    state.selected = undefined; await flushView();
    expect(pin()).toBeUndefined();
    state.scale = .6; await flushView();
    expect(label()).toBeUndefined();
    const svg = findView(root, n => n.props.class === 'terrain')!;
    const target = { closest: () => ({ dataset: { nodeId: String(camp.id) } }) };
    svg.props.onPointermove({ pointerType: 'touch', target }); await flushView();
    expect(label()).toBeUndefined();
    svg.props.onPointermove({ pointerType: 'mouse', target }); await flushView();
    expect(pin()).toBeDefined();
    svg.props.onPointerleave(); await flushView();
    expect(label()).toBeUndefined();
    svg.props.onPointermove({ pointerType: 'mouse', target }); await flushView();
    const classes = label()!.props.class;
    state.mark = undefined; await flushView();
    expect(pin()).toBeUndefined();
    expect(label()!.props.class).toBe(classes);
  } finally { app.unmount(); }
});

it('keeps the wooden sign decorative, below landmarks and above the terrain on either axis', async () => {
  const bounds = { x: -2, y: -2, width: 5, height: 5 };
  const home = { ...camp, id: 8, details: { plot_kind: 'campsite' } };
  const item = { ...camp, parent_id: 8, coordinates: { x: 0, y: 0 } };
  const tiles = [[0, 0], [5, 0], [0, 5]].map(([x, y], i) => ({
    page: {}, node: { ...home, id: 8 + i }, map: { items: i ? [] : [item], bounds, node_id: 8 + i },
    bounds: { ...bounds, x: x - 2, y: y - 2 }, offset: { x, y },
  }));
  const scene = buildMapScene([item], [], bounds);
  const state = reactive({ docked: true });
  const { root, app } = mountView(WorldMapScene, () => ({
    overview: true, markers: scene.markers, grid: scene.grid, view: { x: 0, y: 0, ...scene.area }, scale: 1,
    board: { node: home, map: tiles[0].map, tiles, occupied: () => true, equipment: () => undefined, docked: state.docked },
    selected: item.id, selection: [item.coordinates],
  }));
  try {
    const svg = findView(root, n => n.props.class === 'terrain')!;
    const posts = findView(svg, n => n.props.class === 'signs')!;
    expect(posts.props['aria-hidden']).toBe('true');
    expect(posts.props['pointer-events']).toBe('none');
    const signs = posts.children.filter(c => c.props.class === 'waypost');
    expect(signs).toHaveLength(2);
    expect(signs.every(s => s.tag === 'use' && s.props.href.endsWith('-waypost') && !s.props.onClick)).toBe(true);
    expect(signs.map(s => s.props.transform.split('scale')[1]).sort()).toEqual(['(-1 1)', '(1 1)']);
    expect(svg.children.indexOf(posts)).toBeGreaterThan(svg.children.findIndex(c => c.props.class?.includes('plots')));
    expect(svg.children.indexOf(posts)).toBeLessThan(svg.children.findIndex(c => c.props.role === 'button'));
    const label = () => findView(root, n => n.props.class?.includes('sprite-label'));
    expect(label()).toBeUndefined();
    state.docked = false;
    await flushView();
    expect(label()).toBeDefined();
  } finally { app.unmount(); }
});
