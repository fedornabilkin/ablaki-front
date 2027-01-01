import { expect, it, vi } from 'vitest';
import WorldFigures from '../src/components/pages/world/WorldFigures.vue';
import { ref, nextTick } from 'vue';
import { clientView, findView, mountView } from './helpers/clientView';

const live = vi.hoisted(() => ({ sub: vi.fn(() => () => {}) }));
vi.mock('../src/services/worldSocket', () => ({ subscribeSocket: live.sub }));
clientView(WorldFigures, 'components/pages/world/WorldFigures.vue');

it('keeps the first frame and the ten-second fallback through repeated failed handshakes', async () => {
  vi.useFakeTimers();
  const load = vi.fn(async (_url: string, _options: RequestInit) => ({ ok: true, json: async () => ({ figures: [] }) }));
  vi.stubGlobal('fetch', load);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const parent = { id: 69, type: 'PLOT', details: { plot_kind: 'campsite' } };
  const node = { id: 71, parent_id: 69 };
  const view = mountView(WorldFigures, () => ({
    focus: 71, scale: 1, tiles: [{ node, page: { navigation: { breadcrumbs: [parent, node] } } }],
    view: {}, offset: {}, grid: {},
  }));
  try {
    const [, , receive, down] = live.sub.mock.calls[0] as any;
    down(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0][1]).toMatchObject({ credentials: 'omit', cache: 'no-store' });
    for (const delay of [1800, 4000, 4200]) {
      await vi.advanceTimersByTimeAsync(delay);
      down(false);
    }
    expect(load).toHaveBeenCalledTimes(2);
    receive({ ready: true });
    await vi.advanceTimersByTimeAsync(1000);
    for (let i = 0; i < 5; i++) receive({ changed: true });
    await vi.advanceTimersByTimeAsync(12000);
    expect(load).toHaveBeenCalledTimes(4);
  } finally {
    view.app.unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it('keeps the same figure and subscription when a pan focuses empty land instead of a yard', async () => {
  vi.useFakeTimers();
  const load = vi.fn(async () => ({ ok: true, json: async () => ({ figures: [{ at: [71, 0, 0] }] }) }));
  vi.stubGlobal('fetch', load);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  live.sub.mockClear();
  const release = vi.fn();
  live.sub.mockReturnValue(release);
  const parent = { id: 69, type: 'PLOT', details: { plot_kind: 'campsite' } };
  const node = { id: 71, parent_id: 69 };
  const focus = ref(71), dx = ref(0), border = ref(false);
  const view = mountView(WorldFigures, () => ({
    focus: focus.value, scale: 1,
    tiles: [{ node, offset: { x: 0, y: 0 }, bounds: { x: -2, y: -2, width: 5, height: 5 },
      page: { navigation: { breadcrumbs: [parent, node] } } },
      ...border.value ? [{ node: { id: 82, parent_id: 81 }, offset: { x: 5, y: 0 },
        bounds: { x: 3, y: -2, width: 5, height: 5 },
        page: { navigation: { breadcrumbs: [{ ...parent, id: 81 }, { id: 82 }] } } }] : []],
    view: { x: dx.value, y: 0, width: 300, height: 300 }, offset: { x: dx.value, y: 0 },
    grid: { origin: { minX: 0, maxY: 0 } },
  }));
  const figure = () => findView(view.root, n => n.props.class === 'walker')?.props.transform;
  try {
    await vi.advanceTimersByTimeAsync(200);
    const start = figure();
    expect(start).toBeTruthy();
    for (const id of [69, 0, 71]) {
      focus.value = id;
      dx.value = id === 71 ? 0 : 12;
      await nextTick();
      await vi.advanceTimersByTimeAsync(250);
      expect(figure()).toBeTruthy();
      if (id !== 71) expect(figure()).not.toEqual(start);
    }
    expect(figure()).toEqual(start);
    expect(live.sub).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
    border.value = true;
    focus.value = 82;
    await nextTick();
    await vi.advanceTimersByTimeAsync(250);
    expect(figure()).toEqual(start);
    expect(load).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledTimes(1);
    expect(live.sub).toHaveBeenCalledTimes(2);
    focus.value = 71;
    border.value = false;
    await nextTick();
    expect(figure()).toEqual(start);
    expect(release).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledTimes(2);
  } finally {
    view.app.unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
