import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { effectScope, nextTick, reactive } from 'vue';
import { useMarketBudget, useMarketTrade, type MarketContext } from '../src/hooks/useMarketTrade';
import { loadMarket, type MarketState } from '../src/services/api/worldMarket';
import { apiClient } from '../src/services/httpClient';
import { setBalanceSession } from '../src/services/balanceSignals';
import { loadNodeEconomy } from '../src/services/api/worldEconomy';
import { invalidateBudgets, useBudgetBalance } from '../src/store/budgets';

vi.mock('../src/services/api/worldMarket', async original => ({
  ...await original<typeof import('../src/services/api/worldMarket')>(), loadMarket: vi.fn(),
}));
vi.mock('../src/services/api/worldEconomy', () => ({ loadNodeEconomy: vi.fn() }));
const read = vi.mocked(loadMarket);
const row = { name: 'Камень', inventoryId: 59, icon: 'cube', quantity: 3, base: '2.0000', buy: '2.5000', bid: '1.0000', sell: '0.9000',
  fees: { delivery: '0.3000', owner: '0.1000', city: '0.1000', withholding: '0.1000' } };
function offers(version = 5): MarketState {
  return { cityId: 4, nodeId: 32, version, maximum: 10, reserve: '50.0000', buyRemaining: 2, sellRemaining: 2, nextDelivery: 0,
    fees: { delivery: 1500, city: 500, owner: 500, sell: 1000 }, buy: [{ ...row }], sell: [{ ...row, inventoryId: 86 }] };
}
const success = { data: { changed_node_ids: [32, 4], trade: { direction: 'sell', quantity: 2, total_cr: '1.8000', burned_cr: '0.2000' } } };
const scopes: ReturnType<typeof effectScope>[] = [];
const refresh = vi.fn();
beforeEach(() => {
  read.mockReset().mockResolvedValue(offers());
  const db = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { setItem: db.set.bind(db), getItem: db.get.bind(db), removeItem: db.delete.bind(db) });
  setBalanceSession(refresh.mockReset());
});
afterEach(() => {
  scopes.splice(0).forEach(s => s.stop());
  vi.restoreAllMocks(); vi.unstubAllGlobals(); setBalanceSession();
});
async function setup() {
  const ctx = reactive({ owner: 5, nodeId: 32, session: 1, revision: 0, isHere: true, position: 1, writable: true, wallet: '15.0000' });
  const scope = effectScope(); scopes.push(scope);
  const notify = vi.fn();
  const market = scope.run(() => useMarketTrade(ctx, notify))!;
  await vi.waitFor(() => expect(market.loading.value).toBe(false));
  return { ctx, scope, notify, ...market };
}
it('does not post on selection, cancellation, invalid input, movement, or revoked access', async () => {
  const post = vi.spyOn(apiClient, 'post').mockRejectedValue(new Error('unexpected'));
  const m = await setup();
  const pick = () => m.choose(false, m.state.value!.buy[0]);
  pick(); m.back(); await m.confirm();
  pick();
  for (const q of ['0', '-1', '1.5', '1e0', '', '4']) { m.quantity.value = q; await m.confirm(); }
  m.quantity.value = '1'; m.ctx.position++; await nextTick();
  expect(m.choice.value).toBeUndefined(); await m.confirm();
  await vi.waitFor(() => expect(m.loading.value).toBe(false));
  pick(); m.ctx.isHere = false; await nextTick(); await m.confirm();
  m.ctx.writable = false; await nextTick(); pick(); await m.confirm();
  expect(post).not.toHaveBeenCalled(); expect(refresh).not.toHaveBeenCalled();
});
it('requires a new selection and explicit confirmation when the authoritative offer changes', async () => {
  const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce({ isAxiosError: true, response: { status: 409,
    data: { code: 'MARKET_PRICE_CHANGED', message: 'Цена изменилась.' } } }).mockResolvedValueOnce(success);
  const m = await setup();
  const old = m.state.value!.sell[0];
  m.choose(true, old);
  read.mockResolvedValueOnce(offers(6));
  await m.confirm();
  expect(m.notify).toHaveBeenCalledWith('error', expect.stringContaining('Цена изменилась'));
  expect(m.error.value).toBe(''); expect(m.pending.value).toBeNull();
  m.choose(true, old); await m.confirm(); expect(post).toHaveBeenCalledTimes(1);
  m.choose(true, m.state.value!.sell[0]); m.quantity.value = '2';
  await Promise.all([m.confirm(), m.confirm()]);
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.calls[1][1]).toEqual({ inventory_id: 86, profile_version: 6, direction: 'sell', quantity: 2, unit_price_cr: '0.9000' });
  expect(refresh).toHaveBeenCalledTimes(1);
});
it('restores the unacknowledged trade on reopen and uses its exact body and key only after a click', async () => {
  const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce({ isAxiosError: true, code: 'ERR_NETWORK' }).mockResolvedValueOnce(success);
  const a = await setup();
  a.choose(true, a.state.value!.sell[0]); a.quantity.value = '2'; await a.confirm();
  expect(a.notify.mock.calls.map(call => call[0])).toEqual(['warning']);
  expect(a.previous.value).toBe('2 шт. · +1.8 Cr'); a.scope.stop();
  const b = await setup();
  expect(b.canRetry.value).toBe(true);
  await b.confirm(); expect(post).toHaveBeenCalledTimes(1);
  expect(refresh).not.toHaveBeenCalled();
  await b.confirm(true);
  expect(post.mock.calls[1]).toEqual(post.mock.calls[0]);
  expect(b.notify.mock.calls).toEqual([['success', 'Продано 2 шт. · +1.8 Cr']]);
  expect(b.pending.value).toBeNull(); expect(refresh).toHaveBeenCalledTimes(1);
});
it('discards out-of-order listings and clears private rows on sign-out', async () => {
  const m = await setup();
  let delayed!: (s: MarketState) => void;
  read.mockImplementationOnce(() => new Promise(resolve => { delayed = resolve; }));
  const pending = m.load();
  read.mockResolvedValueOnce(offers(7)); await m.load();
  delayed(offers(3)); await pending;
  expect(m.state.value?.version).toBe(7);
  read.mockImplementationOnce(() => new Promise(resolve => { delayed = resolve; }));
  const previous = m.load(); m.ctx.owner = 0; m.ctx.session++; await nextTick();
  delayed(offers(8)); await previous;
  expect(m.state.value).toBeUndefined(); expect(m.loading.value).toBe(false);
});

it('refreshes market funds and stock from a listing after one purchase, without applying a local delta', async () => {
  const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { changed_node_ids: [32, 4],
    trade: { direction: 'buy', quantity: 2, total_cr: '5.0000', burned_cr: '0.6000' } } });
  const m = await setup();
  m.choose(false, m.state.value!.buy[0]); m.quantity.value = '2';
  const next = offers(); next.reserve = '54.2000'; next.buy[0].quantity = 1;
  read.mockResolvedValueOnce(next);
  await Promise.all([m.confirm(), m.confirm()]);
  expect(post).toHaveBeenCalledOnce(); expect(refresh).toHaveBeenCalledOnce();
  expect(m.notify.mock.calls).toEqual([['success', 'Куплено 2 шт. · −5 Cr']]);
  expect(m.state.value).toEqual(next); expect(m.ctx.wallet).toBe('15.0000');
  m.choose(false, next.buy[0]);
  read.mockResolvedValueOnce({ ...next, reserve: '0.0000', buy: [] });
  m.ctx.revision++;
  await nextTick(); await m.confirm();
  expect(m.choice.value).toBeUndefined();
  expect(m.state.value?.reserve).toBe('0.0000');
  expect(post).toHaveBeenCalledOnce();
});
it('only accepts whole amounts up to the lower of the stock and the server cap', async () => {
  const stock = offers();
  stock.maximum = 100; stock.buy[0].quantity = 123;
  read.mockResolvedValueOnce(stock);
  const m = await setup();
  m.ctx.wallet = '300';
  m.choose(false, stock.buy[0]);
  expect(m.maximum.value).toBe(100);
  for (const n of ['1', '99', '100']) { m.quantity.value = n; expect(m.canConfirm.value).toBe(true); }
  for (const n of ['101', '010', '1.0', '1000', '0', '-1', '']) {
    m.quantity.value = n;
    expect(m.canConfirm.value).toBe(false);
  }
});
it('warns without success or another payment if the receipt disagrees with the accepted price', async () => {
  const post = vi.spyOn(apiClient, 'post').mockResolvedValue(success);
  const m = await setup();
  m.choose(true, m.state.value!.sell[0]);
  await m.confirm(); await m.confirm();
  expect(m.notify.mock.calls.map(c => c[0])).toEqual(['warning']);
  expect(m.pending.value?.body.quantity).toBe(1);
  expect(post).toHaveBeenCalledOnce(); expect(refresh).not.toHaveBeenCalled();
});

it('keeps authorised building funds separate from wallet, reserve and parent, sharing the header read', async () => {
  const ctx = reactive<MarketContext>({ owner: 5, nodeId: 32, session: 1, writable: true, isHere: true, wallet: '800' });
  const scope = effectScope(); scopes.push(scope);
  const [budget, header] = scope.run(() => [useMarketBudget(ctx), useBudgetBalance(() => 1, () => 32)] as const)!;
  const balances = { budget: '12.0000', available: '8.0000', reserved: '4.0000', treasury: '2.0000' };
  header.begin()(balances);
  expect(budget.value).toBeNull();
  ctx.budgetMode = 'header'; await nextTick();
  expect(budget.value?.available).toBe('8.0000');
  expect(loadNodeEconomy).not.toHaveBeenCalled();
  type Report = Awaited<ReturnType<typeof loadNodeEconomy>>;
  const late = Promise.withResolvers<Report>();
  vi.mocked(loadNodeEconomy).mockResolvedValueOnce({ balances } as Report).mockReturnValueOnce(late.promise);
  ctx.nodeId = 77; ctx.budgetMode = 'selected'; await nextTick(); await nextTick();
  expect(loadNodeEconomy).toHaveBeenCalledExactlyOnceWith(77, 1);
  expect(budget.value?.reserved).toBe('4.0000');
  invalidateBudgets(); await nextTick();
  ctx.budgetMode = undefined; await nextTick();
  late.resolve({ balances } as Report); await nextTick();
  expect(budget.value).toBeNull();
  expect(header.available.value).toBe('8.0000');
});

it('does not send a sale above the gross credit cap, even with a funded counter and operations left', async () => {
  read.mockResolvedValueOnce({ ...offers(), sellGrossRemaining: '1.9999' });
  const post = vi.spyOn(apiClient, 'post').mockRejectedValue(new Error('unexpected'));
  const m = await setup();
  m.choose(true, m.state.value!.sell[0]);
  expect(m.canConfirm.value).toBe(true);
  m.quantity.value = '2';
  expect(m.quote.value?.total).toBe('1.8000');
  expect(m.quote.value?.blocked).toContain('дневного лимита продаж');
  expect(m.canConfirm.value).toBe(false);
  await m.confirm();
  expect(post).not.toHaveBeenCalled();
});
