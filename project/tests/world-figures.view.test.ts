import { expect, it, vi } from 'vitest';
import WorldFigures from '../src/components/pages/world/WorldFigures.vue';
import { clientView, mountView } from './helpers/clientView';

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
