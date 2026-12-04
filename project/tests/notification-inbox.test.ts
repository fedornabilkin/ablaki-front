import { createPinia, setActivePinia } from 'pinia';
import { reactive } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useNotificationInbox } from '../src/store/notificationInbox';
import { readAllNotifications, readNotification, type Notification } from '../src/services/api/notificationCenter';

vi.mock('vuex', () => ({ useStore: () => account }));
vi.mock('@/services/worldSocket', () => ({ subscribeSocket: () => () => {} }));
vi.mock('@/services/api/notificationCenter', () => ({
  readAllNotifications: vi.fn(), readNotification: vi.fn(), notificationCount: vi.fn(), notifications: vi.fn(),
}));
const key = vi.hoisted(() => vi.fn());
vi.mock('@/services/requestKey', () => ({ createRequestKey: key }));

const account = reactive({ getters: { 'auth/user': { id: 1 } }, state: { auth: { revision: 1 } } });
const item: Notification = { id: 17, type: 'quest', title: 'Награда', body: 'Готово', created_at: 4, read_at: null, target: '/world/nodes/7' };
let inbox: ReturnType<typeof useNotificationInbox>;

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.stubGlobal('document', { visibilityState: 'hidden' });
  account.getters['auth/user'] = { id: 1 };
  setActivePinia(createPinia());
  inbox = useNotificationInbox();
  inbox.items = [item];
  inbox.count = 1;
});
afterEach(() => {
  inbox.$dispose();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('reuses the read-all key after a lost response and renews it after success', async () => {
  key.mockReturnValueOnce('request-one').mockReturnValueOnce('request-two');
  vi.mocked(readAllNotifications).mockRejectedValueOnce(new Error('lost response')).mockResolvedValue({ unread_count: 0, through_id: 17 });
  await inbox.mark();
  expect(inbox.count).toBe(1);
  expect(inbox.actionError).not.toBe('');
  await inbox.mark();
  expect(inbox.count).toBe(0);
  expect(inbox.actionError).toBe('');
  await inbox.mark();
  expect(vi.mocked(readAllNotifications).mock.calls).toEqual([['request-one'], ['request-one'], ['request-two']]);
});

it('sends one mark while pending and applies the returned notice and unread count', async () => {
  const reply = { item: { ...item, read_at: 9 }, unread_count: 0 };
  const pending = Promise.withResolvers<typeof reply>();
  vi.mocked(readNotification).mockReturnValueOnce(pending.promise);
  const first = inbox.mark(item);
  await inbox.mark(item);
  expect(readNotification).toHaveBeenCalledExactlyOnceWith(17);
  expect(inbox.items[0].read_at).toBeNull();
  pending.resolve(reply);
  expect(await first).toBe('/world/nodes/7');
  expect(inbox.items).toEqual([reply.item]);
  expect(inbox.count).toBe(0);
});

it('ignores a previous account’s late read without altering the new account’s inbox', async () => {
  const reply = { item: { ...item, read_at: 9 }, unread_count: 0 };
  const pending = Promise.withResolvers<typeof reply>();
  vi.mocked(readNotification).mockReturnValueOnce(pending.promise);
  const old = inbox.mark(item);
  account.getters['auth/user'] = { id: 2 };
  const other = { ...item, title: 'Новый игрок' };
  inbox.items = [other];
  inbox.count = 3;
  pending.resolve(reply);
  expect(await old).toBeUndefined();
  expect(inbox.items).toEqual([other]);
  expect(inbox.count).toBe(3);
  expect(inbox.actionError).toBe('');
});
