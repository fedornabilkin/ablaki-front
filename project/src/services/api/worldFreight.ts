import { creditUnits, investmentAmount } from '@/entities/world/credits';
import { integer, record } from './world';

function valid(test: unknown): asserts test {
  if (!test) throw new Error('invalid-world-response');
}

function key(value: unknown) {
  if (value == null) return;
  valid(typeof value === 'string' && /^[0-9a-f]{64}$/.test(value));
  return value;
}

export function parseFreight(value: unknown) {
  const row = record(value);
  const unpack = key(row.unpack);
  const meal = unpack && { token: unpack, expiresAt: integer(row.eat_by, 1) };
  if (row.state == null) {
    valid(meal);
    return { meal, trip: null };
  }
  const { state } = row;
  valid(state === 'offer' || state === 'loading' || state === 'walking');
  const fee = investmentAmount(row.fee);
  const dispatch = key(row.dispatch), recall = key(row.recall), haul = key(row.haul), book = key(row.book);
  const carrier = state === 'offer' || row.role === 'carrier';
  const held = row.held == null ? undefined : investmentAmount(row.held);
  const quantity = state === 'offer' ? 0 : integer(row.quantity, 0, 2);
  const readyAt = row.ready_at == null ? undefined : integer(row.ready_at, 1);
  const until = state === 'offer' ? undefined : integer(row.until, 1);
  valid((state === 'offer') === !!dispatch && (carrier || row.role === 'buyer'));
  valid(!haul || (carrier && state === 'loading' && readyAt && quantity));
  valid(!recall || (state === 'loading' && (carrier || held)));
  valid(!held || (!carrier && quantity));
  valid(state !== 'walking' || quantity);
  const order = book ? { token: book, price: investmentAmount(row.price), fare: investmentAmount(row.fare),
    total: investmentAmount(row.total), expiresAt: integer(row.expires_at, 1) } : null;
  if (order) {
    valid(state === 'loading' && !carrier && quantity < 2 && !held);
    valid(creditUnits(order.fare) * BigInt(quantity + 1) === creditUnits(fee));
    valid(creditUnits(order.price) + creditUnits(order.fare) === creditUnits(order.total));
  }
  return { meal, trip: { state, carrier, quantity, held, fee, dispatch, recall, haul, order, readyAt, until,
    seconds: integer(row.seconds, 1), distance: integer(row.distance_mm, 1) } };
}

export type Freight = ReturnType<typeof parseFreight>;
