import { afterEach, expect, it, vi } from 'vitest';
import { effectScope, nextTick } from 'vue';
import { parseAchievements } from '@/services/api/achievements';
import { useAchievements } from '@/hooks/useAchievements';
import { parseNotification } from '@/services/api/notificationCenter';
import { breadcrumbs } from '@/services/breadcrumbs';
import { readApi } from '@/services/httpClient';

vi.mock('@/services/httpClient', () => ({ readApi: vi.fn() }));
const item = { id: 3, name: 'Первая постройка', code: 'first_construction', earned_at: 1700000000, earned: true };
const page = (rows: unknown[]) => ({ items: rows, _meta: { currentPage: 1, totalCount: rows.length, perPage: 20 } });
const response = (rows: unknown[]) => ({ data: page(rows) }) as Awaited<ReturnType<typeof readApi>>;
const read = vi.mocked(readApi);
afterEach(() => { read.mockReset(); vi.useRealTimers(); });

it('keeps only earned public names and timestamps, including an empty page', () => {
  expect(parseAchievements(page([item]), 1, true).items).toEqual([{ name: item.name, earnedAt: item.earned_at }]);
  expect(parseAchievements(page([]), 1, true).items).toEqual([]);
  expect(() => parseAchievements(page([{...item,earned_at:null}]),1,true)).toThrow();
  expect(() => parseAchievements(page([{...item,earned:false}]),1,false)).toThrow();
  expect(() => parseAchievements(page([item]),2,false)).toThrow();
});

it('links only an explicit first construction hint and accepts legacy inbox responses', () => {
  const notice = { id: 5, type: 'progression', title: 'Получено', body: 'Готово', created_at: 12, read_at: null, target:null };
  expect(parseNotification(notice).target).toBeNull();
  expect(parseNotification({...notice,achievement_code:'future'}).target).toBeNull();
  expect(parseNotification({...notice,achievement_code:item.code}).target).toBe('/users/profile?achievements=earned');
  expect(() => parseNotification({...notice,achievement_code:item.code,target:'//other.site'})).toThrow();
});

it('loads only on demand, cancels stale reads and ignores replies after the account leaves', async () => {
  vi.useFakeTimers();
  const scope = effectScope();
  const list = scope.run(() => useAchievements())!;
  expect(read).not.toHaveBeenCalled();
  let resolve!: (data: ReturnType<typeof response>) => void;
  read.mockImplementationOnce(()=>new Promise(r=>{ resolve=r; })).mockResolvedValueOnce(response([]));
  list.open.value = true; await nextTick();
  list.page.value = 2; list.filter('missing'); list.search.value = ' Дача '; await nextTick();
  expect(read.mock.calls[0][1]?.signal?.aborted).toBe(true);
  resolve(response([item])); await vi.advanceTimersByTimeAsync(0);
  expect(list.result.value?.items).toEqual([]);
  read.mockImplementationOnce(()=>new Promise(r=>{ resolve=r; }));
  await vi.advanceTimersByTimeAsync(260);
  expect(read.mock.calls.at(-1)?.[1]?.params).toEqual({page:1,status:'missing',q:'Дача'});
  scope.stop(); resolve(response([item])); await vi.advanceTimersByTimeAsync(0);
  expect(list.result.value).toBeUndefined();
});

it('uses an exact-login lookup for legacy walls without a private catalogue request', async () => {
  const scope = effectScope();
  const list = scope.run(() => useAchievements({name:'Anna',exact:true}))!;
  read.mockResolvedValueOnce(response([]));
  list.open.value = true; await nextTick();
  expect(read.mock.calls[0][0]).toMatch(/referral\/wall$/);
  expect(read.mock.calls[0][1]?.params).toEqual({name:'Anna',lookup:'login',achievements_page:1});
  scope.stop();
});

it('labels both public achievement wall routes as profiles, without matching unknown URLs', () => {
  const params = { login: 'Анна' };
  expect(breadcrumbs('/u/Анна', params)).toEqual(breadcrumbs('/wall/Анна', params));
  expect(breadcrumbs('/u/extra/path').at(-1)?.title).toBe('Страница не найдена');
});
