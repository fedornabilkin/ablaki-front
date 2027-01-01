import { investmentAmount, creditAmount } from '@/entities/world/credits';
import { integer, record } from './world';

export type PantryAction = 'dry' | 'buy' | 'finish' | 'cancel' | 'list' | 'withdraw' | 'eat' | 'deliver' | 'serve';
function token(value: unknown, job = false) {
  if (typeof value !== 'string' || !(job ? /^[a-f0-9]{32}$/ : /^[a-f0-9]{64}$/).test(value)) throw new Error('invalid-world-response');
  return value;
}
function serving(row: Record<string, unknown>) {
  return { token: token(row.token), price: investmentAmount(row.price), expiresAt: integer(row.expires_at, 1) };
}
function order(value: unknown) {
  const row = record(value);
  if (row.intent !== 'dry' && row.intent !== 'buy') throw new Error('invalid-world-response');
  return { intent: row.intent, price: investmentAmount(row.price), token: token(row.token, true), readyAt: integer(row.ready_at, 1) };
}
function batch(value: unknown) {
  const row = record(value), roots = integer(row.roots, 0, 10);
  if (row.problem != null) {
    if (typeof row.problem !== 'string' || row.terms != null) throw new Error('invalid-world-response');
    return { roots, problem: row.problem, terms: null, price: null };
  }
  if (roots !== 10) throw new Error('invalid-world-response');
  return { roots, problem: null, terms: token(row.terms), price: investmentAmount(row.price) };
}
function community(value: unknown) {
  const raw = record(value), roots = integer(raw.roots, 0, 1000000);
  const meal = raw.meal == null ? null : serving(record(raw.meal));
  const order = raw.order == null ? null : serving(record(raw.order));
  const liquid = creditAmount(raw.liquid);
  if (roots % 2 || (!roots && meal) || (order && liquid === '0.0000')) throw new Error('invalid-world-response');
  return { roots, liquid, meal, order };
}
export function parsePantry(value: unknown) {
  if (value == null) return null;
  const row = record(value), count = integer(row.count, 0, 44), capacity = integer(row.capacity);
  const first = row.first == null ? null : record(row.first);
  if (![36,44].includes(capacity) || !!count !== !!first || !!row.job === !!row.dry ||
    (first && (typeof first.listed !== 'boolean' || typeof first.resell !== 'boolean'))) throw new Error('invalid-world-response');
  return { count, capacity, ...(row.reserve == null ? {} : { reserve: community(row.reserve) }),
    space: integer(row.space, 0, Math.max(0, capacity-count)),
    first: first && { ...serving(first), listed: first.listed === true, resell: first.resell === true },
    offer: row.offer == null ? null : serving(record(row.offer)),
    dry: row.dry == null ? null : batch(row.dry), job: row.job == null ? null : order(row.job) };
}
export type Pantry = NonNullable<ReturnType<typeof parsePantry>>;
