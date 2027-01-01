import { effectScope, nextTick, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { beginWorldPayment, setBalanceSession } from '../src/services/balanceSignals';
import { clearBudgets, invalidateBudgets, useBudgetBalance } from '../src/store/budgets';
import { useBalancePulse } from '../src/hooks/useBalancePulse';

afterEach(() => {
  clearBudgets();
  setBalanceSession();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('shares the authorised balance, never a quote, between views of the same account only', () => {
  const scope = effectScope();
  const node = ref(19), session = ref(4);
  const [header, panel, child] = scope.run(() => [
    useBudgetBalance(() => session.value, () => node.value),
    useBudgetBalance(() => session.value, () => 19),
    useBudgetBalance(() => session.value, () => 20),
  ])!;
  const before = header.begin();
  child.begin()('3.0000');
  panel.begin()({ budget: '10.0000', reserved: '2.0000', available: '8.0000', treasury: '1.0000' });
  before('1.0000');
  expect(header.available.value).toBe('8.0000');
  expect(panel.balances.value?.budget).toBe('10.0000');
  const late = header.begin();
  node.value = 20;
  late('2.0000');
  expect(header.available.value).toBe('3.0000');
  expect(panel.available.value).toBe('8.0000');
  const revoked = child.begin();
  invalidateBudgets();
  header.begin()(null);
  revoked('3.0000');
  expect(child.available.value).toBeNull();
  const previous = panel.begin();
  clearBudgets();
  session.value++;
  previous('200.0000');
  expect(panel.available.value).toBeNull();
  expect(header.available.value).toBeNull();
  scope.stop();
});

it('treats payments as invalidations, without applying replayed totals or touching logistics', () => {
  const reconcile = vi.fn();
  setBalanceSession(reconcile);
  for (const path of ['economy/buy-elixir', 'economy/food', 'economy/goals/claim', 'markets/3/trade',
    '/nodes/4/invest', '/nodes/4/map-buy', '/beds/3/water', 'builds/7/stop']) {
    beginWorldPayment(path)({ wallet_after: '100.0000' });
    expect(reconcile).toHaveBeenLastCalledWith({ personal: true, objects: true });
  }
  beginWorldPayment('/economy/storage/3/expand')({});
  expect(reconcile).toHaveBeenLastCalledWith({ personal: true, objects: false });
  for (const path of ['/nodes/4/budget-grant', '/nodes/4/budget-collect', '/nodes/4/collect']) {
    beginWorldPayment(path)({});
    expect(reconcile).toHaveBeenLastCalledWith({ personal: false, objects: true });
  }
  reconcile.mockClear();
  beginWorldPayment('builds/7/heartbeat')({ work: { ended_at: null } });
  beginWorldPayment('/storage/transfer')({});
  const old = beginWorldPayment('economy/buy-elixir');
  const other = vi.fn();
  setBalanceSession(other);
  old({ paid_cr: '5.0000' });
  expect(reconcile).not.toHaveBeenCalled();
  expect(other).not.toHaveBeenCalled();
});

it('compares exact consecutive server values, including a fast reversal, and respects reduced motion', async () => {
  vi.useFakeTimers();
  let reduced = false;
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) });
  const value = ref<string | null>(null), actor = ref(1), scope = effectScope();
  const pulse = scope.run(() => useBalancePulse(() => value.value, () => actor.value))!;
  async function set(next: string, direction = '') {
    value.value = next;
    await nextTick();
    expect(pulse.value).toBe(direction);
  }
  await set('800000000000000.0000');
  await set('800000000000000.0002', 'credit-up');
  await set('800000000000000.0001', 'credit-down');
  vi.advanceTimersByTime(1000);
  expect(pulse.value).toBe('');
  actor.value++;
  await set('0.0000');
  reduced = true;
  await set('7.5000');
  scope.stop();
});

it('reconciles an ended hired batch without reading balances for active or pending pulses', () => {
  const refresh = vi.fn();
  setBalanceSession(refresh);
  const pulse = beginWorldPayment('objects/77/mining/heartbeat');
  const ended = { working: false, pending_quantity: 0, status: 'idle', work_id: null, employment: { owner: false } };
  pulse({ ...ended, working: true, status: 'working', work_id: 3 });
  pulse({ ...ended, status: 'pending', pending_quantity: 1 });
  pulse({ ...ended, employment: { owner: true } });
  pulse({ ...ended, employment: null });
  expect(refresh).not.toHaveBeenCalled();
  pulse(ended);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(refresh).toHaveBeenCalledWith({ personal: true, objects: true });
  setBalanceSession(vi.fn());
  pulse(ended);
  expect(refresh).toHaveBeenCalledTimes(1);
});
