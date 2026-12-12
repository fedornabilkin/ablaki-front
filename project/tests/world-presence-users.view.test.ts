import { h } from 'vue';
import { expect, it, vi } from 'vitest';
import WorldPresenceUsers from '../src/components/pages/world/WorldPresenceUsers.vue';
import RequestState from '../src/components/RequestState.vue';
import UserAvatar from '../src/components/user/UserAvatar.vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';

const users = vi.hoisted(() => vi.fn());
vi.mock('../src/services/api/worldPresence', () => ({ loadPresenceUsers: users }));
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('naive-ui', () => {
  const block = (tag: string) => ({ setup: (_: unknown, { slots }: any) => () => h(tag, slots.default?.()) });
  return { NModal: block('section'), NAlert: block('aside'), NSkeleton: block('span'), NAvatar: block('span'), NButton: block('button') };
});
clientView(WorldPresenceUsers, 'components/pages/world/WorldPresenceUsers.vue');
clientView(RequestState, 'components/RequestState.vue');
clientView(UserAvatar, 'components/user/UserAvatar.vue');

it('retries the selected object and links each player to their wall without inventing online status', async () => {
  users.mockRejectedValueOnce(new Error('private details')).mockResolvedValueOnce({
    items: [{ id: 8, username: 'Игрок 1' }], total: 1, pageCount: 1, pageSize: 20, currentPage: 1,
  });
  const { root, app } = mountView(WorldPresenceUsers, () => ({ nodeId: 7, label: 'Стоянка' }));
  try {
    await flushView();
    expect(viewText(root)).not.toContain('private details');
    findView(root, n => n.tag === 'button' && viewText(n).includes('Повторить'))!.props.onClick();
    await flushView();
    expect(users).toHaveBeenLastCalledWith(7, 1, '');
    const profile = findView(root, n => n.tag === 'a')!;
    expect(profile.props.to).toBe('/wall/' + encodeURIComponent('Игрок 1'));
    expect(viewText(profile)).toBe('Игрок 1');
    expect(findView(root, n => n.props['aria-label'] === 'В сети')).toBeUndefined();
  } finally { app.unmount(); }
});

it('shows an empty state when the last character has left', async () => {
  users.mockResolvedValueOnce({ items: [], total: 0, pageCount: 0, pageSize: 20, currentPage: 1 });
  const { root, app } = mountView(WorldPresenceUsers, () => ({ nodeId: 9, label: 'Лес' }));
  try {
    await flushView();
    expect(viewText(root)).toContain('Здесь пока никого нет.');
    expect(findView(root, n => n.tag === 'a')).toBeUndefined();
  } finally { app.unmount(); }
});
