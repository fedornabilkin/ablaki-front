import { creditAmount, creditUnits } from '@/entities/world/credits';
import { integer, record } from './world';

function valid(test: unknown): asserts test {
  if (!test) throw new Error('invalid-world-response');
}

export function aidQuote(value: unknown, price: string) {
  const row = record(value);
  valid(['covered', 'contribution', 'limit', 'withdrawal', 'funds', 'available'].includes(String(row.status)));
  const personal = creditAmount(row.personal), share = creditAmount(row.share);
  valid(creditUnits(personal) + creditUnits(share) === creditUnits(price));
  valid((row.status === 'available') === (creditUnits(share) > 0n));
  return { status: String(row.status), personal, share };
}

export function parseAid(value: unknown, price?: string) {
  const row = record(value);
  valid(typeof row.token === 'string' && /^[0-9a-f]{64}$/.test(row.token));
  valid(typeof row.enabled === 'boolean' && typeof row.market === 'boolean');
  const latest = row.latest == null ? null : record(row.latest);
  const audit = row.audit == null ? null : record(row.audit);
  valid(row.enabled ? ['active', 'contribution', 'withdrawal'].includes(String(row.standing)) : !row.standing && !latest && !row.quote);
  if (latest) valid(['fee','meal','night'].includes(String(latest.kind)));
  if (row.enabled) valid(Boolean(row.quote) === Boolean(price));
  return {
    token: row.token, enabled: row.enabled, market: row.market, standing: String(row.standing ?? ''),
    cap: creditAmount(row.cap), balance: creditAmount(row.balance),
    meal: integer(row.meal, 0, 48), night: integer(row.night, 0, 120), end: row.end == null ? null : integer(row.end, 1),
    quote: price && row.enabled ? aidQuote(row.quote, price) : null,
    latest: latest ? { kind: String(latest.kind), amount: creditAmount(latest.amount), at: integer(latest.at, 1) } : null,
    audit: audit ? { residents: integer(audit.residents), fees: creditAmount(audit.fees), services: creditAmount(audit.services),
      portions: integer(audit.portions), stays: integer(audit.stays), since: audit.since == null ? null : integer(audit.since,1) } : null,
  };
}
