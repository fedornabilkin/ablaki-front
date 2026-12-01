import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import NavBar from '../src/components/navbar/NavBar.vue';
import OnlineUsers from '../src/components/navbar/OnlineUsers.vue';
import DailyRewards from '../src/components/navbar/DailyRewards.vue';

const mocks = vi.hoisted(() => ({ authenticated: false, heartbeat: vi.fn(), count: vi.fn(), users: vi.fn(), claim: vi.fn(), available: null as any }));
vi.mock('/ablakin-fire-logo.png', () => ({ default: '/ablakin-fire-logo.png' }));
vi.mock('naive-ui', () => ({
  NButton: { setup: (_: unknown, { attrs, slots }: any) => () => h('button', attrs, slots.default?.()) },
  NModal: { props: ['show'], setup: (props: any, { slots }: any) => () => props.show ? h('section', { role: 'dialog' }, slots.default?.()) : null },
}));
vi.mock('vuex', () => ({ useStore: () => ({ state: { auth: { revision: 1 } }, getters: { 'auth/user': { id: 1 }, 'auth/isAuthenticated': mocks.authenticated }, dispatch: vi.fn() }) }));
vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/', fullPath: '/' }) }));
vi.mock('../src/store/world', () => ({ useWorldStore: () => ({ dataRevision: 1 }) }));
vi.mock('../src/components/navbar/HeaderAccount.vue', () => ({ default: { render: () => h('div') } }));
vi.mock('../src/components/pages/world/WorldMvpProgress.vue', () => ({ default: { render: () => h('div') } }));
vi.mock('../src/components/user/UserList.vue', () => ({ default: { render: () => h('div') } }));
vi.mock('../src/components/RequestState.vue', () => ({ default: { render: () => h('div') } }));
vi.mock('../src/hooks/useDailyRewards', () => ({ useDailyRewards: () => ({ available: { data: mocks.available }, claiming: ref(null), claim: mocks.claim }) }));
vi.mock('../src/services/api/portal', () => ({ onlineUsers: mocks.users, errorText: () => 'Ошибка' }));
vi.mock('../src/services/api/header', async importOriginal => ({ ...await importOriginal<typeof import('../src/services/api/header')>(), onlineCount: mocks.count, heartbeat: mocks.heartbeat }));
clientView(NavBar, 'components/navbar/NavBar.vue');
clientView(OnlineUsers, 'components/navbar/OnlineUsers.vue');
clientView(DailyRewards, 'components/navbar/DailyRewards.vue');
let app: { unmount: () => void } | undefined;
beforeEach(() => {
  vi.useFakeTimers(); vi.clearAllMocks(); mocks.authenticated = false;
  mocks.heartbeat.mockResolvedValue({ count: 1, windowSeconds: 300 });
  vi.stubGlobal('window', { scrollY: 0, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn(), removeEventListener: vi.fn(), documentElement: { style: { setProperty: vi.fn() } } });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  mocks.available = ref({ items: [{ id: 'bonus' }] });
  mocks.count.mockResolvedValue({ count: 5, windowSeconds: 300 }); mocks.users.mockResolvedValue([]);
  mocks.claim.mockImplementation(() => { mocks.available.value = { items: [] }; });
});
afterEach(() => { app?.unmount(); app = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });

it('keeps online and bonus mounted through compact-header scroll changes and opens online without navigation', async () => {
  const view = mountView(NavBar); app = view.app; await flushView();
  const online = () => findView(view.root, node => node.tag === 'button' && node.props.title === 'Пользователи онлайн')!;
  const bonus = () => findView(view.root, node => node.tag === 'button' && String(node.props.class).includes('bonus-button'));
  const firstOnline = online(), firstBonus = bonus(); expect(firstBonus).toBeDefined();
  const menu = findView(view.root, node => node.props.id === 'site-navigation')!;
  expect(menu).toBeDefined();
  expect(firstOnline.props.href).toBeUndefined(); expect(viewText(firstOnline)).toContain('5');
  const scroll = () => vi.mocked(window.addEventListener).mock.calls.filter(call => call[0] === 'scroll').forEach(call => (call[1] as () => void)());
  for (const y of [300, 0, 400, 0]) { window.scrollY = y; scroll(); await flushView(); expect(findView(view.root, node => node.props.id === 'site-navigation')).toBe(menu); expect(menu.style.display).toBe(y ? 'none' : ''); }
  expect(online()).toBe(firstOnline); expect(bonus()).toBe(firstBonus); expect(mocks.count).toHaveBeenCalledOnce();
  firstOnline.props.onClick(); await flushView();
  expect(findView(view.root, node => node.props.role === 'dialog')).toBeDefined(); expect(mocks.users).toHaveBeenCalledOnce();
  mocks.count.mockResolvedValue({ count: 6, windowSeconds: 300 });
  await vi.advanceTimersByTimeAsync(60_000); await flushView(); expect(online()).toBe(firstOnline); expect(viewText(online())).toContain('6');
  firstBonus!.props.onClick(); await flushView(); expect(mocks.claim).toHaveBeenCalledWith('bonus'); expect(bonus()).toBeUndefined();
});

it('sends a visit for a visible player and keeps timer heartbeats distinct', async () => {
  mocks.authenticated = true;
  const view = mountView(OnlineUsers); app = view.app; await flushView();
  expect(mocks.heartbeat).toHaveBeenLastCalledWith(true);
  await vi.advanceTimersByTimeAsync(60_000); await flushView();
  expect(mocks.heartbeat).toHaveBeenLastCalledWith(false);
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
  await vi.advanceTimersByTimeAsync(180_000); await flushView();
  expect(mocks.heartbeat).toHaveBeenCalledTimes(2);
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  for (const [event, listener] of vi.mocked(document.addEventListener).mock.calls) {
    if (event === 'visibilitychange') (listener as () => void)();
  }
  await flushView();
  expect(mocks.heartbeat).toHaveBeenCalledTimes(3);
  expect(mocks.heartbeat).toHaveBeenLastCalledWith(true);
});
