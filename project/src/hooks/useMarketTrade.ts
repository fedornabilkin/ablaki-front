import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { observeInventoryChanges } from '@/services/inventorySignals';
import { useSimpleWorldCommand } from './useSimpleWorldCommand';
import { loadMarket, marketTotal, type MarketItem, type MarketState } from '@/services/api/worldMarket';
import { budgetRevision, useBudgetBalance } from '@/store/budgets';
import { loadNodeEconomy } from '@/services/api/worldEconomy';
import { worldError } from '@/services/api/world';
import { marketQuote, type MarketChoice } from '@/entities/world/marketQuote';
import { formatExactCredits } from '@/entities/world/credits';

export interface MarketContext {
  direct?: boolean; nodeId: number; session: number; owner: number; writable: boolean; isHere: boolean;
  position?: number; revision?: number; wallet?: string; budgetMode?: 'header' | 'selected';
}

// The building account and the counter's buyback allowance are different.
// Inside the market the map header already reads its account. From the city,
// only the authorised owner reads the selected building, never the city.
export function useMarketBudget(ctx: MarketContext) {
  const account = useBudgetBalance(() => ctx.session, () => ctx.owner && ctx.budgetMode ? ctx.nodeId : null);
  watch([() => ctx.owner, () => ctx.session, () => ctx.nodeId, () => ctx.budgetMode, budgetRevision],
    async (_, __, cleanup) => {
      if (!ctx.owner || ctx.budgetMode !== 'selected') return;
      let current = true;
      cleanup(() => { current = false; });
      const accept = account.begin();
      try {
        const economy = await loadNodeEconomy(ctx.nodeId, 1);
        if (current) accept(economy.balances);
      } catch {
        if (current) accept(null);
      }
    }, { immediate: true });
  return account.balances;
}

export function useMarketTrade(ctx: MarketContext, notify: (type: 'success' | 'warning' | 'error', text: string) => void) {
  const state = shallowRef<MarketState>(), choice = shallowRef<MarketChoice>();
  const quantity = ref('1'), loading = ref(false), error = ref('');
  const path = computed(() => 'markets/' + ctx.nodeId + '/trade');
  // Same scope as the archive market. A missing receipt survives closing the dialog or reloading the tab.
  const runner = useSimpleWorldCommand(computed(() => ctx.owner + '.market.' + (ctx.direct ? ctx.nodeId : state.value?.cityId ?? ctx.nodeId)), computed(() => ctx.session));
  const { pending, busy } = runner;
  const maximum = computed(() => Math.min(choice.value?.item.quantity ?? 0, state.value?.maximum ?? 0));
  const quote = computed(() => choice.value && state.value && /^[1-9]\d{0,2}$/.test(quantity.value)
    ? marketQuote(state.value, choice.value, Number(quantity.value), ctx.wallet) : undefined);
  const locked = computed(() => busy.value || loading.value || !!pending.value);
  const atMarket = computed(() => ctx.isHere && !runner.travelNode.value);
  const allowed = computed(() => !!ctx.owner && atMarket.value && ctx.writable && !!state.value);
  const canConfirm = computed(() => allowed.value && !locked.value && !!quote.value && !quote.value.blocked);
  const previous = computed(() => {
    const input = pending.value?.body;
    if (!input || !['buy', 'sell'].includes(String(input.direction)) || typeof input.quantity !== 'number' ||
      !Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > 100 ||
      typeof input.unit_price_cr !== 'string' || !/^\d{1,12}\.\d{4}$/.test(input.unit_price_cr)) return;
    return summary(input.direction === 'buy', input.quantity, marketTotal(input.unit_price_cr, input.quantity));
  });
  const canRetry = computed(() => !!pending.value && !!previous.value && allowed.value && !busy.value && !loading.value &&
    (pending.value.path === path.value || !ctx.direct && pending.value.path === 'markets/' + state.value?.cityId + '/trade'));
  function summary(buy: boolean, count: number, total: string) {
    return count + ' шт. · ' + (buy ? '−' : '+') + formatExactCredits(total) + ' Cr';
  }
  let sequence = 0, request: AbortController | undefined;
  async function load(message = '') {
    if (busy.value || !ctx.owner) return;
    const version = ++sequence;
    request?.abort();
    request = new AbortController();
    choice.value = undefined;
    loading.value = true;
    error.value = message;
    try {
      const next = await loadMarket(ctx.nodeId, request.signal);
      if (version !== sequence) return;
      if (next.nodeId !== ctx.nodeId || !!next.direct !== !!ctx.direct) throw new Error('invalid-market-address');
      state.value = next;
    } catch (cause) {
      if (version !== sequence) return;
      state.value = undefined;
      error.value = worldError(cause);
    } finally { if (version === sequence) loading.value = false; }
  }
  function choose(bag: boolean, item: MarketItem) {
    const side = bag ? 'sell' : 'buy';
    if (locked.value || choice.value || !state.value?.[side].includes(item)) return;
    error.value = '';
    quantity.value = '1';
    choice.value = { side, item };
  }
  function back() { if (!busy.value) choice.value = undefined; }
  async function confirm(retry = false) {
    const input = quote.value?.input;
    if (retry ? !canRetry.value : (!canConfirm.value || !input)) return;
    const version = sequence;
    error.value = '';
    const result = retry ? await runner.retry() : await runner.submit(path.value, input);
    if (version !== sequence) return;
    choice.value = undefined;
    if (pending.value) {
      notify('warning', 'Результат сделки пока неизвестен.');
      return;
    }
    if (!result) {
      notify('error', (runner.error.value || 'Сделка отклонена.') + ' Выберите товар заново.');
      await load();
      return;
    }
    // The common command has already checked the receipt against this exact key and notified the balance store.
    const trade = result.trade as { direction: string; quantity: number; total_cr: string };
    notify('success', (trade.direction === 'buy' ? 'Куплено ' : 'Продано ') +
      summary(trade.direction === 'buy', trade.quantity, trade.total_cr));
    await load();
  }
  watch(() => [ctx.owner, ctx.session, ctx.nodeId] as const, () => {
    request?.abort(); sequence++; loading.value = false; error.value = '';
    state.value = undefined; choice.value = undefined;
    void load();
  }, { immediate: true });
  watch([() => ctx.isHere, () => ctx.position], () => {
    runner.travelNode.value = null;
    if (choice.value && !busy.value) void load('Место изменилось. Выберите товар заново.');
  });
  watch(() => ctx.writable, writable => {
    if (!writable && choice.value && !busy.value) {
      back();
      error.value = 'Условия изменились. Выберите товар заново.';
    }
  });
  function resume() {
    if (busy.value || pending.value) return;
    void load(choice.value ? 'Рынок обновлён. Выберите товар заново.' : '');
  }
  watch(() => ctx.revision, resume);
  const unsubscribe = observeInventoryChanges(resume);
  onScopeDispose(() => { sequence++; request?.abort(); unsubscribe(); });
  return { state, choice, quantity, quote, maximum, busy, pending, loading, error, locked,
    previous, atMarket, canConfirm, canRetry, choose, back, confirm, load };
}
