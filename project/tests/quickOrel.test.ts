import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { createRenderer, h, reactive, ref, nextTick, ssrContextKey } from 'vue';
import GameLobby from '../src/components/pages/games/GameLobby.vue';
const context = vi.hoisted(() => ({ route: null as any, store: null as any, page: null as any, state: null as any, mutate: vi.fn(), refresh: vi.fn(), refreshSummary: vi.fn() }));
// These checks exercise GameLobby.setup; child rendering is outside their scope.
vi.mock('naive-ui', () => ({ NAlert: {}, NButton: {}, NCard: {}, NForm: {}, NFormItem: {}, NInputNumber: {}, NModal: {}, NPopconfirm: {} }));
vi.mock('../src/components/PageHeader.vue', () => ({ default: {} }));
vi.mock('../src/components/PagePager.vue', () => ({ default: {} }));
vi.mock('../src/components/RequestState.vue', () => ({ default: {} }));
vi.mock('../src/components/pages/games/GameStakeFilter.vue', () => ({ default: {} }));
vi.mock('../src/components/pages/games/GamePageLayout.vue', () => ({ default: {} }));
vi.mock('../src/components/pages/games/saper/SaperBoard.vue', () => ({ default: {} }));
vi.mock('../src/components/pages/games/GameToolbar.vue', () => ({ default: {} }));
vi.mock('../src/components/pages/games/saper/SaperSuggestions.vue', () => ({ default: {} }));
vi.mock('vue-router', () => ({ useRoute: () => context.route }));
vi.mock('vuex', () => ({ useStore: () => context.store }));
vi.mock('../src/hooks/useListQuery', () => ({ useListQuery: () => ({ page: ref(1), search: ref(''), filters: ref({}), params: ref({}), reset: () => {} }) }));
vi.mock('../src/hooks/usePageRequest', () => ({ usePageRequest: (_load, initial) => ({ data: initial === null ? ref(null) : context.page, loading: ref(false), error: ref(''), refresh: initial === null ? context.refreshSummary : context.refresh }) }));
vi.mock('../src/services/api/portal', async original => ({ ...await original(), mutate: context.mutate }));
const flush = async () => { for (let i = 0; i < 8; i++) { await Promise.resolve(); await nextTick(); } };
const renderer = createRenderer<any, any>({ createElement: () => ({}), createText: () => ({}), createComment: () => ({}), setText() {}, setElementText() {}, patchProp() {}, parentNode: () => null, nextSibling: () => null, insert() {}, remove() {} });
let app: ReturnType<typeof renderer.createApp>;
afterEach(() => app.unmount());
beforeEach(async () => {
  context.route = reactive({ path: '/world/nodes/21/casino/orel', fullPath: '/world/nodes/21/casino/orel', meta: { casinoGame: 'orel' }, query: {} });
  context.store = reactive({ state: { auth: { revision: 1 } }, getters: { 'auth/user': { id: 37, person: { credit: 100 } } }, dispatch: vi.fn().mockResolvedValue(null) });
  context.page = ref({ items: [{ id: 9, user_id: 38, username: 'Test02', kon: 5, created_at: 1 }], total: 1, pageSize: 20, currentPage: 1, pageCount: 1 });
  context.mutate.mockReset(); context.refresh.mockReset(); context.refreshSummary.mockReset();
  // Run the real page setup inside Vue's lifecycle; API and route are isolated fixtures.
  const subject = { setup(props, ctx) { context.state = (GameLobby as any).setup(props, ctx); return () => h('div'); } };
  app = renderer.createApp(subject); app.provide(ssrContextKey, {modules: new Set()}); app.mount({});
});
it('plays inline once and applies the returned overview without fetching it again', async () => {
  let complete!: (value: any) => void;
  context.mutate.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
  const game = context.page.value.items[0];
  context.state.quickPlay(game, 1); context.state.quickPlay(game, 1);
  expect(context.mutate).toHaveBeenCalledExactlyOnceWith('orel/play/9', 'post', { hod: 1 });
  expect(context.state.selected.value).toBeNull();
  complete({ game: { win: true }, gamer: { id: 37 }, overview: {
    summary: { today: { played: 1, wins: 1, balance: 4.5, date: '2026-09-30', timezone: 'Europe/Moscow' }, own: { count: 0, amount: 0 } },
    recent: [{ id: 9, kon: 5, win: true }],
  } }); await flush();
  expect(context.state.playedRows.value[9]).toEqual({text: 'Вы выиграли!', result: 'win'});
  expect(context.state.notice.value).toBe('');
  expect(context.page.value.items).toEqual([]);
  expect(context.state.snapshot.value.summary.today.played).toBe(1);
  context.state.quickPlay(game, 2); expect(context.mutate).toHaveBeenCalledTimes(1); expect(context.refresh).not.toHaveBeenCalled();
  expect(context.refreshSummary).not.toHaveBeenCalled();
  expect(context.store.dispatch).toHaveBeenCalledWith('auth/setData', { id: 37 });
  expect(context.store.dispatch).not.toHaveBeenCalledWith('auth/fetchData');
});
it('keeps a failed row playable and ignores a response belonging to another session', async () => {
  const game = context.page.value.items[0];
  context.mutate.mockRejectedValueOnce(new Error('offline')); context.state.quickPlay(game, 1); await flush();
  expect(context.state.busy.value).toBe(false); expect(context.state.playedRows.value[9].result).toBe('error');
  context.store.dispatch.mockClear();
  let complete!: (value: any) => void; context.mutate.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
  context.state.quickPlay(game, 2); context.store.state.auth.revision++; complete({ game: { win: false } }); await flush();
  expect(context.state.playedRows.value[9]).toBeUndefined(); expect(context.store.dispatch).not.toHaveBeenCalled();
});
it('refuses insufficient balance and invalid coin sides', () => {
  const game = context.page.value.items[0]; context.state.quickPlay(game, 3);
  context.store.getters['auth/user'].person.credit = 0; context.state.quickPlay(game, 1);
  expect(context.mutate).not.toHaveBeenCalled();
});
it('keeps Saper creation closed even when an old creation link is opened', async () => {
  context.route.meta.casinoGame = 'saper';
  context.route.query = { create: '1' };
  await flush();
  expect(context.state.saper.value).toBe(true);
  expect(context.state.showCreate.value).toBe(false);
  expect(context.state.validCreate.value).toBe(false);
});
