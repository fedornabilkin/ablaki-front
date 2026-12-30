import { publicScreen } from '../src/services/api/publicAtlas';
import { reactive } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import Main from '../src/components/pages/Main.vue';
import WorldAtlas from '../src/components/pages/world/WorldAtlas.vue';
import WorldMapBoard from '../src/components/pages/world/WorldMapBoard.vue';
import PanMap from '../src/components/pages/world/PanMap.vue';
import WorldRim from '../src/components/pages/world/WorldRim.vue';
import WorldMapScene from '../src/components/pages/world/WorldMapScene.vue';


vi.mock('../src/hooks/useToasts', () => ({ useToasts: () => ({}) }));
const mocks = vi.hoisted(() => ({ route: null as any, auth: null as any, read: vi.fn(), position: null as any, replace: vi.fn() }));
vi.mock('../src/components/pages/world/AtlasChronicle.vue', () => ({ __esModule: true, default: { render: () => null } }));
vi.mock('../src/hooks/useWorldPresence', () => ({
  useWorldPresence: () => ({ counts: { value: {} }, enabled: { value: true }, get current() { return mocks.position; } }),
}));
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ push: vi.fn(), replace: mocks.replace }) }));
vi.mock('vuex', () => ({ useStore: () => mocks.auth }));
vi.mock('../src/services/api/world', () => ({ loadWorldScreen: mocks.read, worldError: () => 'Ошибка' }));

vi.mock('../src/services/api/portal', () => ({ list: async () => ({ items: [] }), emptyPage: () => ({ items: [] }) }));
vi.mock('../src/components/pages/world/WorldActivityPanel.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/home/PrizeFund.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/RandomTip.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/forum/ForumThemeList.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/user/UserList.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/RequestState.vue', () => ({ default: { render: () => null } }));
vi.mock('naive-ui', async importOriginal => ({ ...await importOriginal<typeof import('naive-ui')>(), NCard: { render: () => null } }));
clientView(Main, 'components/pages/Main.vue');
clientView(WorldAtlas, 'components/pages/world/WorldAtlas.vue');
clientView(WorldMapBoard, 'components/pages/world/WorldMapBoard.vue');
clientView(PanMap, 'components/pages/world/PanMap.vue');
clientView(WorldRim, 'components/pages/world/WorldRim.vue');
clientView(WorldMapScene, 'components/pages/world/WorldMapScene.vue');


afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });
it('opens the actual home map, switches between isolated guest and player maps across login and logout and follows a deep link', async () => {
  const world = { id: 1, type: 'WORLD', label: 'Земля', coordinates: { x: 0, y: 0 }, status: 'active',
    map: { width: 5, height: 5, x: -2, y: -2 }, footprint: null, map_kind: null, plot_kind: null, working: false, presence_count: 2 };
  const country = { ...world, id: 2, label: 'Север', type: 'COUNTRY' };
  const get = vi.fn(async (url: string) => {
    const data = url.endsWith('?id=2') ? { path: [world, country], items: [], cells: [] } : { path: [world], items: [country], cells: [] };
    console.log('Public Atlas fixture GET', url.split('v1/').pop(), Buffer.byteLength(JSON.stringify(data)), 'bytes');
    return { ok: true, json: async () => data };
  });
  vi.stubGlobal('fetch', get);
  mocks.route = reactive({ path: '/', fullPath: '/', params: {}, query: {} });
  mocks.auth = reactive({ state: { auth: { revision: 1 } }, getters: {} });
  mocks.position = reactive({ value: null });
  const { root, app } = mountView(Main);
  try {
    await vi.waitFor(() => expect(viewText(root)).toContain('Земля'));
    await flushView();
    expect(findView(root, n => n.props.class?.includes('pan-map'))).toBeDefined();
    expect(get).toHaveBeenCalledTimes(1);
    const account = publicScreen({ path: [{ ...world, label: 'Мир игрока' }], items: [], cells: [] }, null);
    mocks.read.mockResolvedValue(account);
    mocks.auth.getters['auth/user'] = { id: 8 };
    mocks.auth.getters['auth/isAuthenticated'] = true;
    mocks.auth.state.auth.revision++;
    await vi.waitFor(() => expect(viewText(root)).toContain('Мир игрока'));
    expect(mocks.read).toHaveBeenCalledWith(null, false, true);
    expect(get).toHaveBeenCalledTimes(1);
    mocks.auth.getters['auth/user'] = null;
    mocks.auth.getters['auth/isAuthenticated'] = false;
    mocks.auth.state.auth.revision++;
    await vi.waitFor(() => expect(viewText(root)).toContain('Земля'));
    expect(viewText(root)).not.toMatch(/Мир игрока|Хранилище|Перенести|Построить|Купить|Выгрузить|Исследовать/);
    expect(get).toHaveBeenCalledTimes(2);
    mocks.route.query = { atlas: '2' };
    mocks.route.fullPath = '/?atlas=2';
    await vi.waitFor(() => expect(get.mock.calls.some(([url]) => url.endsWith('atlas?id=2'))).toBe(true));
    await flushView();
    expect(viewText(root)).toContain('Север');
    // Initial guest, logout and the country, no repeated parent.
    expect(get).toHaveBeenCalledTimes(3);
    // Even the just-seeded root needs a fresh decision when opened by URL.
    // A denial restores the last allowed location and drops the old snapshot.
    get.mockResolvedValueOnce({ ok: false, status: 404 } as any);
    mocks.route.query = { atlas: '1', utm_source: 'story' };
    mocks.route.fullPath = '/?atlas=1&utm_source=story#atlas';
    await vi.waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1));
    const previous = mocks.replace.mock.calls[0][0];
    expect(previous.query).toMatchObject({ atlas: '2', utm_source: 'story' });
    mocks.route.query = previous.query;
    mocks.route.fullPath = '/?atlas=2&utm_source=story#atlas';
    await vi.waitFor(() => expect(viewText(root)).toContain('Север'));
    expect(viewText(root)).toContain('Место из ссылки больше недоступно');
    expect(mocks.read).toHaveBeenCalledTimes(1);
    for (const call of get.mock.calls as unknown as [string, RequestInit][]) {
      expect(call[1].credentials).toBe('omit');
      expect(call[1].headers).toBeUndefined();
    }
  } finally { app.unmount(); }
});

it('keeps the guest home available when the old backend has no atlas', async () => {
  const get = vi.fn().mockResolvedValue({ ok: false, status: 404 });
  vi.stubGlobal('fetch', get);
  mocks.route = reactive({ path: '/', fullPath: '/', params: {}, query: {} });
  mocks.auth = reactive({ state: { auth: { revision: 1 } }, getters: {} });
  mocks.position = reactive({ value: null });
  const { root, app } = mountView(Main);
  try {
    await vi.waitFor(() => expect(viewText(root)).toContain('Публичная карта сейчас недоступна.'));
    expect(viewText(root)).toContain('Войти в мир');
    expect(viewText(root)).not.toContain('Доступ к карте изменился');
    expect(get).toHaveBeenCalledTimes(1);
    expect(mocks.read).not.toHaveBeenCalled();
  } finally { app.unmount(); }
});
