import { it, expect } from 'vitest';
import { parseMarket } from '../src/services/api/worldMarket';
import { marketQuote } from '../src/entities/world/marketQuote';

const item = { inventory_id: 33, name: 'Уголь', quantity: 7, icon: 'cube', item_code: 'classic-coal',
  prices: { base_cr: '1.1111', delivery_cr: '0.1667', city_cr: '0.0556', owner_cr: '0.0556',
    buy_cr: '1.3890', bid_cr: '0.5555', sell_burn_cr: '0.0556', sell_cr: '0.4999' } };
const fixture = {
  market: { node_id: 11, city_id: 4, profile_version: 8, max_quantity: 6, next_delivery_at: 0, buyback_available_cr: '10.0000',
    fees: { delivery_bps: 1500, city_bps: 500, owner_bps: 500, sell_burn_bps: 1000 } },
  buy: { items: [item], limits: { remaining: 1, maximum_cr: '8.0000', spent_cr: '1.0000' } },
  sell: { items: [{ ...item, inventory_id: 28, quantity: 3 }], limits: { remaining: 4 } },
};
it('extends the server lines exactly, with applied rounding per item and the correct stock id', () => {
  const state = parseMarket(fixture);
  expect(state.nodeId).toBe(11);
  const buy = marketQuote(state, { side: 'buy', item: state.buy[0] }, 3, '4.1670')!;
  expect(buy.blocked).toBe('');
  expect(buy.lines.map(i => i.amount)).toEqual(['3.3333', '0.5001', '0.1668', '0.1668']);
  expect(buy.total).toBe('4.1670');
  expect(buy.input).toEqual({ direction: 'buy', inventory_id: 33, quantity: 3, profile_version: 8, unit_price_cr: '1.3890' });
  const sell = marketQuote(state, { side: 'sell', item: state.sell[0] }, 3, '0.0000')!;
  expect(sell.lines[1]).toMatchObject({ amount: '0.1668', deduct: true });
  expect(sell.total).toBe('1.4997');
  expect(sell.input).toMatchObject({ inventory_id: 28, direction: 'sell', unit_price_cr: '0.4999' });
});
it('rejects stale offers, reverse rows, overflows, mixed fees and unavailable money', () => {
  const state = parseMarket(fixture);
  const buy = { side: 'buy' as const, item: state.buy[0] }, sell = { side: 'sell' as const, item: state.sell[0] };
  for (const q of [0, -1, 1.5, NaN, Infinity, 7, 1000]) expect(marketQuote(state, buy, q)).toBeUndefined();
  expect(marketQuote(state, sell, 4)).toBeUndefined();
  expect(marketQuote(parseMarket(fixture), buy, 1)).toBeUndefined();
  expect(marketQuote(state, { ...sell, item: buy.item }, 1)).toBeUndefined();
  expect(marketQuote(state, buy, 3, '4.1669')?.blocked).toContain('личных');
  expect(marketQuote(state, buy, 6)?.blocked).toContain('лимита');
  expect(marketQuote({ ...state, reserve: '1.6000' }, sell, 3)?.blocked).toContain('выкупа');
  expect(marketQuote({ ...state, sellRemaining: 0 }, sell, 1)?.blocked).toContain('сделок');
  buy.item.fees!.city = '0.0010';
  expect(marketQuote(state, buy, 1)?.blocked).toContain('расчёт');
  delete sell.item.fees;
  expect(marketQuote(state, sell, 1)?.blocked).toContain('расчёт');
});

it('requires a fresh, delivery-free stock quote for both directions at a depot', () => {
  const lot = { ...item, revision: 77, item_id: 9, category: 'classic-metal',
    prices: { ...item.prices, delivery_cr: '0.0000', buy_cr: '1.2223' } };
  const state = parseMarket({ ...fixture, market: { ...fixture.market, direct: true },
    buy: { ...fixture.buy, items: [lot] }, sell: { ...fixture.sell, items: [{ ...lot, inventory_id: 41 }] } });
  expect(state.direct).toBe(true);
  for (const side of ['buy', 'sell'] as const) {
    const choice = { side, item: state[side][0] };
    const result = marketQuote(state, choice, 2)!;
    expect(result.blocked).toBe('');
    expect(result.input).toMatchObject({ item_id: 9, stock_revision: 77, inventory_id: side === 'buy' ? 33 : 41 });
    expect(result.total).toBe(side === 'buy' ? '2.4446' : '0.9998');
    delete choice.item.stock;
    expect(marketQuote(state, choice, 2)?.blocked).toContain('расчёт');
  }
  const legacy = parseMarket(fixture);
  expect(marketQuote({ ...legacy, direct: true }, { side: 'buy', item: legacy.buy[0] }, 1)?.blocked).toContain('расчёт');
});

it('checks the shared gross sales allowance before withholding, independently from the buy quota', () => {
  const withAllowance = (value: string) => parseMarket({ ...fixture, sell: { ...fixture.sell,
    limits: { remaining: 4, gross_remaining_cr: value } } });
  for (const [amount, blocked] of [['1.1109', true], ['1.1110', false], ['0.0000', true]] as const) {
    const state = withAllowance(amount);
    const sale = marketQuote(state, { side: 'sell', item: state.sell[0] }, 2)!;
    expect(sale.total).toBe('0.9998');
    expect(Boolean(sale.blocked)).toBe(blocked);
    expect(marketQuote(state, { side: 'buy', item: state.buy[0] }, 1)?.blocked).toBe('');
  }
  expect(() => withAllowance('-1.0000')).toThrow();
  const old = parseMarket(fixture);
  expect(marketQuote(old, { side: 'sell', item: old.sell[0] }, 2)?.blocked).toBe('');
});
