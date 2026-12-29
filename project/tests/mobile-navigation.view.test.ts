import { expect, it, vi } from 'vitest';
import { h, reactive } from 'vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import MobileNav from '@/components/navbar/MobileNav.vue';
import WorldWorkspaceNav from '@/components/pages/world/WorldWorkspaceNav.vue';
import HeaderAccount from '@/components/navbar/HeaderAccount.vue';
import UserAvatar from '@/components/user/UserAvatar.vue';
import AnimatedNumber from '@/components/AnimatedNumber.vue';

const route = reactive({ path: '/', meta: {} });
const getters = reactive({
  'auth/isAuthenticated': false,
  'auth/user': { id: 8, username: 'Лена', person: { rating: 24, credit: 19320536, balance: 12 } },
});
vi.mock('vue-router', () => ({ useRoute: () => route }));
vi.mock('vuex', () => ({ useStore: () => ({ getters, state: { auth: { revision: 1 } } }) }));
vi.mock('naive-ui', () => ({
  NAvatar: { setup: (_: unknown, { slots }: any) => () => h('span', slots.default?.()) },
}));
vi.mock('@/components/navbar/NotificationBell.vue', () => ({ default: { render: () => h('button') } }));
clientView(MobileNav, 'components/navbar/MobileNav.vue');
clientView(WorldWorkspaceNav, 'components/pages/world/WorldWorkspaceNav.vue');
clientView(HeaderAccount, 'components/navbar/HeaderAccount.vue');
clientView(UserAvatar, 'components/user/UserAvatar.vue');
clientView(AnimatedNumber, 'components/AnimatedNumber.vue');

it('switches shortcuts on sign-in and highlights only the current section, including nested pages', async () => {
  const { root, app } = mountView(MobileNav);
  const links = () => findView(root, n => n.tag === 'nav')!.children.filter(n => n.tag === 'a');
  const targets = () => links().map(n => n.props.to);
  const selected = () => links().filter(n => n.props['aria-current'] === 'page').map(n => n.props.to);
  try {
    expect(targets()).toEqual(['/users', '/statistic', '/wiki']);
    expect(selected()).toEqual([]);
    getters['auth/isAuthenticated'] = true;
    await flushView();
    expect(targets()).toEqual(['/world/camp', '/world/character', '/world/workspace/inventory', '/world/workspace/recipes']);
    expect(selected()).toEqual([]);
    for (const link of links()) {
      expect(link.props['aria-label']).toBe(viewText(link).trim());
      expect(findView(link, n => n.tag === 'i')).toBeDefined();
    }
    for (const [path, tab] of [
      ['/world/nodes/83', '/world/camp'], ['/world/character', '/world/character'],
      ['/world/workspace/inventory', '/world/workspace/inventory'], ['/world/workspace/map', '/world/workspace/recipes'],
      ['/worldwide', ''],
    ]) {
      route.path = path;
      await flushView();
      expect(selected()).toEqual(tab ? [tab] : []);
    }
    getters['auth/isAuthenticated'] = false;
    await flushView();
    expect(targets()).not.toContain('/world/camp');
  } finally { app.unmount(); }
});

it('keeps manufacturing accessible from storage only for an available workshop', async () => {
  route.path = '/world/nodes/4';
  const props = reactive<{ nodeId?: number }>({ nodeId: 4 });
  const { root, app } = mountView(WorldWorkspaceNav, () => ({ ...props }));
  const craft = () => findView(root, n => n.props['aria-label'] === 'Изготовление');
  try {
    expect(craft()?.props.to).toBe('/world/nodes/4#craft');
    props.nodeId = undefined;
    await flushView();
    expect(craft()).toBeUndefined();
  } finally { app.unmount(); route.path = '/'; }
});

it('keeps the full credit value accessible and links the avatar directly to the profile', () => {
  const { root, app } = mountView(HeaderAccount, () => ({ compact: true }));
  try {
    const account = findView(root, n => n.props.class === 'account-overview')!;
    expect(account.children.map(n => n.props.to ?? n.tag)).toEqual(['/rating', 'span', 'button', '/users/profile']);
    expect(account.children[0].props.title).toBe('Рейтинг: 24');
    expect(account.children[1].props['aria-label']).toBe('Кредиты: 19320536');
    expect(account.children[1].props.onClick).toBeUndefined();
    expect(findView(account, n => n.props.class === 'short')?.text).toContain('млн');
    const profile = account.children[3];
    expect(profile.props['aria-label']).toBe('Профиль Лена');
    expect(findView(profile, n => n.props.class === 'avatar-picture')?.children[0].props.size).toBe(28);
    expect(findView(profile, n => n !== profile && n.tag === 'a')).toBeUndefined();
  } finally { app.unmount(); }
});
