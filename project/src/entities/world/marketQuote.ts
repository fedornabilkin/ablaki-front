import { marketTotal, type MarketItem, type MarketState } from '@/services/api/worldMarket';
import { creditUnits } from './credits';

export type MarketSide = 'buy' | 'sell';
export interface MarketChoice { side: MarketSide; item: MarketItem }

/** Sales consume the shared allowance at the bid, before the seller's withholding. */
export function marketLimitReason(state: MarketState, side: MarketSide, item: MarketItem, count: number): string {
  const buy = side === 'buy';
  if (!(buy ? state.buyRemaining : state.sellRemaining)) return 'На сегодня лимит сделок исчерпан.';
  if (buy) {
    if (state.daily && creditUnits(state.daily.spent) + creditUnits(marketTotal(item.buy, count)) > creditUnits(state.daily.maximum))
      return 'Сумма выше остатка дневного лимита.';
  } else {
    const gross = creditUnits(marketTotal(item.bid, count));
    if (state.sellGrossRemaining !== undefined && gross > creditUnits(state.sellGrossRemaining))
      return 'Сумма до удержания выше остатка дневного лимита продаж.';
    if (gross > creditUnits(state.reserve)) return 'На рынке не хватает средств для выкупа.';
  }
  return '';
}

/** Scale the server's already rounded lines, never reapply the percentage to a basket. */
export function marketQuote(state: MarketState, choice: MarketChoice, count: number, wallet?: string) {
  const { side, item } = choice;
  if (!state[side].includes(item) || !Number.isSafeInteger(count) ||
      count < 1 || count > Math.min(item.quantity, state.maximum)) return;
  const unit = item[side], total = marketTotal(unit, count);
  const fees = item.fees, buy = side === 'buy';
  const lines: [string, string][] = !fees ? [] : buy
    ? [['Товар', item.base], ['Доставка', fees.delivery], ['Городу', fees.city], ['Владельцу рынка', fees.owner]]
    : [['Выкуп', item.bid], ['Удержание', fees.withholding]];
  const sum = lines.reduce((s, [, value], i) => s + (!buy && i === 1 ? -1n : 1n) * creditUnits(value), 0n);
  let blocked = marketLimitReason(state, side, item, count);
  if ((state.direct && (!item.stock || fees?.delivery !== '0.0000')) || !fees || sum !== creditUnits(unit)) blocked = 'Нужен новый расчёт рынка.';
  else if (!blocked && buy && wallet && /^\d+(\.\d{1,4})?$/.test(wallet) && creditUnits(wallet) < creditUnits(total))
    blocked = 'Не хватает личных кредитов.';
  return {
    total, blocked, lines: lines.map(([name, price], i) => ({ name, amount: marketTotal(price, count), deduct: !buy && i === 1 })),
    input: { ...item.stock, direction: side, inventory_id: item.inventoryId, quantity: count, unit_price_cr: unit, profile_version: state.version },
  };
}
