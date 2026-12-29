import { effectScope, nextTick } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useSquareDiscussion } from '../src/hooks/useSquareDiscussion';

const { list, detail, mutate } = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn(), mutate: vi.fn() }));
vi.mock('../src/services/api/portal', () => ({ list, detail, mutate, errorText: () => 'Ошибка' }));

const themes = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, title: 'Тема ' + i }));
const posts = (id: number) => Array.from({ length: 12 }, (_, i) => ({ id: 12 - i, theme_id: id }));
const flush = async () => { await nextTick(); await Promise.resolve(); await nextTick(); };
function setup(user?: number) {
  const scope = effectScope();
  let session = 1;
  detail.mockImplementation(async (url: string) => ({ id: Number(url.split('/')[1]), is_closed: false }));
  list.mockImplementation(async (path, _, query) => ({ items: path === 'forum-theme' ? themes : posts(query['filter[theme_id]']) }));
  const state = scope.run(() => useSquareDiscussion(() => user, () => session))!;
  return { ...state, dispose: () => scope.stop(), logout: () => { session++; } };
}
afterEach(() => vi.resetAllMocks());

it('requests five recent topics only, then reads the latest posts in the selected topic in chronological order', async () => {
  const f = setup();
  await flush();
  expect(list).toHaveBeenCalledTimes(1);
  expect(list).toHaveBeenCalledWith('forum-theme', 1, { sort: '-last_comment_created_at', 'per-page': 5 });
  expect(f.topics.data.value).toHaveLength(5);
  f.select(themes[1]); await flush();
  expect(list).toHaveBeenLastCalledWith('forum-comment', 1, { 'filter[theme_id]': 2, expand: 'user', sort: '-created_at', 'per-page': 10 });
  expect(f.thread.data.value?.posts.map(p => p.id)).toEqual([3,4,5,6,7,8,9,10,11,12]);
  expect(f.canReply.value).toBe(false);
  f.dispose();
});

it('ignores a late response and denies a closed topic or a mismatched reply', async () => {
  const f = setup(15);
  let resolve!: (v: unknown) => void;
  detail.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  f.select(themes[0]); await flush();
  detail.mockResolvedValueOnce({ id: 2, is_closed: true });
  f.select(themes[1]); await flush();
  resolve({ id: 1, is_closed: false }); await flush();
  expect(f.thread.data.value?.theme.id).toBe(2);
  expect(f.canReply.value).toBe(false);
  expect(list).toHaveBeenCalledTimes(2);
  f.draft.text.value = 'Ответ';
  await f.submit();
  expect(mutate).not.toHaveBeenCalled();
  list.mockResolvedValueOnce({ items: posts(42) });
  f.select(themes[2]); await flush();
  expect(f.thread.data.value).toBeNull();
  expect(f.thread.error.value).toBeTruthy();
  f.dispose();
});

it('submits once despite double click and refreshes the same discussion and the board', async () => {
  const f = setup(15);
  f.select(themes[0]); await flush();
  f.draft.text.value = '   ';
  await f.submit();
  expect(mutate).not.toHaveBeenCalled();
  f.draft.text.value = ' Привет! ';
  const pending = f.submit();
  f.select(themes[1]);
  await f.submit(); await pending;
  expect(mutate).toHaveBeenCalledTimes(1);
  expect(mutate).toHaveBeenCalledWith('forum-comment', 'post', { theme_id: 1, comment: 'Привет!' });
  expect(f.draft.text.value).toBe('');
  expect(f.thread.data.value?.theme.id).toBe(1);
  expect(f.sent.value).toBe(true);
  expect(list).toHaveBeenCalledTimes(4);
  f.dispose();
});

it('keeps unsent text, requires a read after failure and never posts after session change', async () => {
  const f = setup(15);
  f.select(themes[0]); await flush();
  f.draft.text.value = 'Мой ответ';
  mutate.mockRejectedValueOnce(new Error('offline'));
  await f.submit(); await f.submit();
  expect(f.failure.value).toBeTruthy();
  expect(f.draft.text.value).toBe('Мой ответ');
  await f.check();
  expect(f.failure.value).toBe('');
  f.logout();
  await f.submit();
  expect(mutate).toHaveBeenCalledTimes(1);
  f.dispose();
});

it('does not request posts when access was revoked', async () => {
  const f = setup(15);
  detail.mockRejectedValueOnce(new Error('403'));
  f.select(themes[0]); await flush();
  expect(f.thread.error.value).toBeTruthy();
  expect(f.canReply.value).toBe(false);
  expect(list).toHaveBeenCalledTimes(1);
  f.dispose();
});
