import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { useNotificationInbox } from '../src/store/notificationInbox';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import NavBar from '../src/components/navbar/NavBar.vue';
import OnlineUsers from '../src/components/navbar/OnlineUsers.vue';
import DailyRewards from '../src/components/navbar/DailyRewards.vue';
import NotificationBell from '../src/components/navbar/NotificationBell.vue';
import NotificationItem from '../src/components/user/NotificationItem.vue';
import NotificationSettings from '../src/components/pages/user/NotificationSettings.vue';
import * as inbox from '../src/services/api/notificationCenter';

vi.mock('../src/services/api/telegramChannel', () => ({ telegramSettings: async () => ({ channel:'https://t.me/example_channel' }) }));
const mocks = vi.hoisted(() => ({ authenticated: false, subscribe: vi.fn(), heartbeat: vi.fn(), count: vi.fn(), users: vi.fn(), claim: vi.fn(), available: null as any }));
vi.mock('/ablakin-fire-logo.png', () => ({ default: '/ablakin-fire-logo.png' }));
vi.mock('naive-ui', () => ({
  NButton: { setup: (_: unknown, { attrs, slots }: any) => () => h('button', attrs, slots.default?.()) },
  NPopover: { setup: (_: unknown, { attrs, slots }: any) => () => h('div', attrs, [slots.trigger?.(), slots.default?.()]) },
  NSwitch: { setup: (_: unknown, { attrs }: any) => () => h('button', { role: 'switch', ...attrs }) },
  NAlert: { setup: (_: unknown, { slots }: any) => () => h('aside', slots.default?.()) },
  NModal: { props: ['show'], setup: (props: any, { slots }: any) => () => props.show ? h('section', { role: 'dialog' }, slots.default?.()) : null },
}));
vi.mock('vuex', () => ({ useStore: () => ({ state: { auth: { revision: 1 } }, getters: { 'auth/user': { id: 1 }, 'auth/isAuthenticated': mocks.authenticated }, dispatch: vi.fn() }) }));
vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/', fullPath: '/' }), useRouter: () => ({ resolve: (href: string) => ({ href }) }) }));
vi.mock('../src/store/world', () => ({ useWorldStore: () => ({ dataRevision: 1 }) }));
vi.mock('../src/components/navbar/HeaderAccount.vue', () => ({ default: { render: () => h('div') } }));
vi.mock('../src/components/pages/world/WorldMvpProgress.vue', () => ({ default: { render: () => h('div') } }));
vi.mock('../src/components/user/UserList.vue', () => ({ default: { render: () => h('div') } }));
vi.mock('../src/components/RequestState.vue', () => ({ default: { setup: (_: unknown, { slots }: any) => () => h('div', slots.default?.()) } }));
vi.mock('../src/hooks/useDailyRewards', () => ({ useDailyRewards: () => ({ available: { data: mocks.available }, claiming: ref(null), claim: mocks.claim }) }));
vi.mock('../src/services/worldSocket', () => ({ subscribeSocket: mocks.subscribe }));
vi.mock('../src/services/api/portal', () => ({ onlineUsers: mocks.users, errorText: () => 'Ошибка' }));
vi.mock('../src/services/api/header', async importOriginal => ({ ...await importOriginal<typeof import('../src/services/api/header')>(), onlineCount: mocks.count, heartbeat: mocks.heartbeat }));
clientView(NavBar, 'components/navbar/NavBar.vue');
clientView(OnlineUsers, 'components/navbar/OnlineUsers.vue');
clientView(DailyRewards, 'components/navbar/DailyRewards.vue');
clientView(NotificationBell, 'components/navbar/NotificationBell.vue');
clientView(NotificationItem, 'components/user/NotificationItem.vue');
clientView(NotificationSettings, 'components/pages/user/NotificationSettings.vue');
let app: { unmount: () => void } | undefined;
beforeEach(() => {
  setActivePinia(createPinia());
  vi.useFakeTimers(); vi.clearAllMocks(); mocks.authenticated = false;
  mocks.subscribe.mockImplementation((channel, params, receive) => {
    if (channel === 'online') receive({ count: 5, windowSeconds: 300 });
    return () => {};
  });
  mocks.heartbeat.mockResolvedValue({ count: 1, windowSeconds: 300 });
  vi.stubGlobal('window', { scrollY: 0, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('document', { querySelector: vi.fn(() => null), visibilityState: 'visible', addEventListener: vi.fn(), removeEventListener: vi.fn(), documentElement: { style: { setProperty: vi.fn() } } });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  mocks.available = ref({ items: [{ id: 'bonus' }] });
  mocks.count.mockResolvedValue({ count: 5, windowSeconds: 300 }); mocks.users.mockResolvedValue([]);
  mocks.claim.mockImplementation(() => { mocks.available.value = { items: [] }; });
});
afterEach(() => { app?.unmount(); app = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });

it('marks one notification from its card and the rest from the bell header', async () => {
  const first = { id: 1, title: 'Постройка готова', body: 'Работы завершены.', type: 'construction', target: '/world/nodes/4', created_at: 100, read_at: null };
  const second = { ...first, id: 2, type: 'absence', title: 'Пока вас не было', target: null };
  vi.spyOn(inbox, 'notificationCount').mockResolvedValue(2);
  vi.spyOn(inbox, 'notifications').mockResolvedValueOnce({ items: [first, second], unread_count: 2, next_cursor: null })
    .mockResolvedValueOnce({ items: [first, second].map(item => ({ ...item, read_at: 120 })), unread_count: 0, next_cursor: null });
  const single = vi.spyOn(inbox, 'readNotification').mockResolvedValue({ item: { ...first, read_at: 110 }, unread_count: 1 });
  const all = vi.spyOn(inbox, 'readAllNotifications').mockResolvedValue({ through_id: 2, unread_count: 0 });
  const preferences = vi.spyOn(inbox, 'notificationPreferences');
  const center = useNotificationInbox();
  try {
    const view = mountView(NotificationBell); app = view.app;
    expect(findView(view.root, n => n.props['onUpdate:show'])?.props.class).toContain('app-popover');
    Object.assign(findView(view.root, n => n.tag === 'section')!, { focus() {} });
    findView(view.root, n => !!n.props['onUpdate:show'])!.props['onUpdate:show'](true);
    await flushView();
    const card = findView(view.root, n => n.tag === 'article')!;
    expect(findView(card, n => n.props.href === first.target)?.text).toBe(first.title);
    expect(findView(card, n => n.props['aria-label'] === 'Строительство')).toBeDefined();
    expect(findView(card, n => n.props['aria-label'] === 'Непрочитано')).toBeDefined();
    expect(findView(view.root, n => n.props.class === 'notification-badge')?.text).toBe('2');
    expect(findView(view.root, n => n.props.class === 'bell-symbol has-unread')).toBeDefined();
    expect(findView(view.root, n => n.props.to === '/notification')).toBeDefined();
    expect(viewText(view.root)).toContain(second.title);
    const readButton = () => findView(card, n => n.tag === 'button');
    expect(readButton()?.props['aria-label']).toContain(first.title);
    await readButton()!.props.onClick();
    expect(single).toHaveBeenCalledWith(first.id);
    expect(readButton()).toBeUndefined();
    expect(findView(card, n => n.props['aria-label'] === 'Непрочитано')).toBeUndefined();
    const header = findView(view.root, n => n.props.class === 'notification-heading')!;
    expect(findView(header, n => n.props['aria-label'] === 'Настройки уведомлений')?.props.to).toBe('/notifications/settings');
    expect(preferences).not.toHaveBeenCalled();
    const readAllButton = () => findView(header, n => n.props['aria-label'] === 'Прочитать все');
    await readAllButton()!.props.onClick();
    expect(all).toHaveBeenCalledOnce();
    expect(readAllButton()).toBeUndefined();
    expect(viewText(view.root)).not.toContain(second.title);
    expect(viewText(view.root)).toContain(first.title);
    expect(findView(view.root, n => n.props.class === 'notification-badge')).toBeUndefined();
    expect(findView(view.root, n => n.props.class === 'bell-symbol')).toBeDefined();
    expect(findView(view.root, n => n.props.title === 'Отметить прочитанным')).toBeUndefined();
  } finally { center.$dispose(); vi.restoreAllMocks(); }
});

it('saves a category on the settings page and reloads the server state after a rejected change', async () => {
  const initial: inbox.NotificationPreference = { type: 'quest', channel: 'in_app', enabled: true, revision: 1, timezone: 'Europe/Moscow', quiet_start_minute: null, quiet_end_minute: null };
  const updated = { ...initial, enabled: false, revision: 2 };
  const load = vi.spyOn(inbox, 'notificationPreferences').mockResolvedValueOnce([initial]).mockResolvedValueOnce([updated]);
  const save = vi.spyOn(inbox, 'configureNotification').mockResolvedValueOnce([updated]).mockRejectedValueOnce(new Error('conflict'));
  try {
    const view = mountView(NotificationSettings); app = view.app; await flushView();
    const toggle = () => findView(view.root, n => n.props.role === 'switch')!;
    expect(toggle().props['aria-label']).toBe('Награды');
    expect(toggle().props.value).toBe(true);
    await toggle().props['onUpdate:value'](false); await flushView();
    expect(save).toHaveBeenCalledWith(initial, false);
    expect(toggle().props.value).toBe(false);
    await toggle().props['onUpdate:value'](true); await flushView();
    expect(save).toHaveBeenLastCalledWith(updated, true);
    expect(toggle().props.disabled).toBe(true);
    const reload = findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Обновить настройки')!;
    expect(viewText(reload)).not.toContain('Обновить');
    await reload.props.onClick();
    await flushView();
    expect(load).toHaveBeenCalledTimes(2);
    expect(toggle().props.value).toBe(false);
    expect(toggle().props.disabled).toBe(false);
  } finally { vi.restoreAllMocks(); }
});

it('opens the website-specific Telegram invite in a separate tab', async () => {
  const view = mountView(NavBar);
  app = view.app;
  await flushView();
  const channel = findView(view.root, node => node.tag === 'a' && node.props['aria-label'] === 'Канал Ablakin в Telegram');
  expect(channel?.props).toMatchObject({
    href: 'https://t.me/example_channel',
    target: '_blank',
    rel: 'noopener noreferrer',
  });
  expect(channel?.children[0].props.icon.iconName).toBe('telegram');
});

it('can open the collapsed navigation after scrolling and closes it on section selection', async () => {
  window.scrollY = 300;
  const view = mountView(NavBar); app = view.app; await flushView();
  const toggle = findView(view.root, n => n.props['aria-controls'] === 'site-navigation')!;
  const menu = findView(view.root, n => n.props.id === 'site-navigation')!;
  expect(findView(menu, n => n.props.to === '/exchange')).toBeUndefined();
  expect(toggle.props['aria-expanded']).toBe(false);
  toggle.props.onClick(); await flushView();
  expect(toggle.props['aria-expanded']).toBe(true);
  expect(menu.style.display).toBe('');
  findView(menu, n => n.props.to === '/world/camp')!.props.onClick(); await flushView();
  expect(toggle.props['aria-expanded']).toBe(false);
  expect(menu.style.display).toBe('none');
});

it('keeps online and bonus mounted through compact-header scroll changes and opens online without navigation', async () => {
  const view = mountView(NavBar); app = view.app; await flushView();
  const online = () => findView(view.root, node => node.tag === 'button' && node.props.title === 'Пользователи онлайн')!;
  const bonus = () => findView(view.root, node => node.tag === 'button' && String(node.props.class).includes('bonus-button'));
  const firstOnline = online(), firstBonus = bonus(); expect(firstBonus).toBeDefined();
  const menu = findView(view.root, node => node.props.id === 'site-navigation')!;
  expect(menu).toBeDefined();
  expect(findView(view.root, n => n.props['aria-label'] === 'Дизайн')).toBeUndefined();
  expect(firstOnline.props.href).toBeUndefined(); expect(viewText(firstOnline)).toContain('5');
  const scroll = () => vi.mocked(window.addEventListener).mock.calls.filter(call => call[0] === 'scroll').forEach(call => (call[1] as () => void)());
  for (const y of [300, 0, 400, 0]) { window.scrollY = y; scroll(); await flushView(); expect(findView(view.root, node => node.props.id === 'site-navigation')).toBe(menu); expect(menu.style.display).toBe(y ? 'none' : ''); }
  expect(online()).toBe(firstOnline); expect(bonus()).toBe(firstBonus); expect(mocks.count).not.toHaveBeenCalled();
  firstOnline.props.onClick(); await flushView();
  expect(findView(view.root, node => node.props.role === 'dialog')).toBeDefined(); expect(mocks.users).toHaveBeenCalledOnce();
  const onlineSocket = mocks.subscribe.mock.calls.find(call => call[0] === 'online')!;
  onlineSocket[2]({ count: 6, windowSeconds: 300 });
  await vi.advanceTimersByTimeAsync(60_000); await flushView(); expect(online()).toBe(firstOnline); expect(viewText(online())).toContain('6');
  firstBonus!.props.onClick(); await flushView(); expect(mocks.claim).toHaveBeenCalledWith('bonus'); expect(bonus()).toBeUndefined();
});

it('clears the socket count on disconnect and performs no periodic online HTTP requests', async () => {
  const view = mountView(OnlineUsers); app = view.app; await flushView();
  const subscription = mocks.subscribe.mock.calls.find(call => call[0] === 'online')!;
  subscription[3](false);
  await vi.advanceTimersByTimeAsync(180_000); await flushView();
  expect(viewText(view.root)).toContain('—');
  expect(mocks.count).not.toHaveBeenCalled();
  expect(mocks.heartbeat).not.toHaveBeenCalled();
  subscription[2]({ count: 2, windowSeconds: 300 }); await flushView();
  expect(viewText(view.root)).toContain('2');
});

it('uses the home atlas trail after a delayed mount and keeps the compact threshold stable', async () => {
  const view = mountView(NavBar); app = view.app; await flushView();
  const header = findView(view.root, n => n.tag === 'header')!;
  const menu = findView(view.root, n => n.props.id === 'site-navigation')!;
  let height = 62;
  header.getBoundingClientRect = () => ({ height, bottom: height });
  vi.mocked(document.querySelector).mockImplementation(key => key === '[data-atlas-trail]'
    ? { getBoundingClientRect: () => ({ bottom: height + 30 - window.scrollY }) } as Element : null);
  const scroll = vi.mocked(window.addEventListener).mock.calls.find(call => call[0] === 'scroll')![1] as () => void;
  for (const [y, compact] of [[20, false], [31, true], [26, true], [15, false], [166, true], [0, false]] as const) {
    window.scrollY = y;
    scroll(); await flushView();
    expect(menu.style.display).toBe(compact ? 'none' : '');
    height = compact ? 41 : 62;
  }
});
