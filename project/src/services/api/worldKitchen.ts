import { parseAid } from './worldAid';
import { parseFreight } from './worldFreight';
import { parsePantry } from './worldPantry';
import { readApi } from '@/services/httpClient';
import config from '@/config/config';
import { integer, record } from './world';
import { investmentAmount } from '@/entities/world/credits';
import { parseHealth } from './worldMvp';
function window(value: unknown) {
  if (value === null) return null;
  const r = record(value);
  if (!['breakfast', 'lunch', 'dinner'].includes(String(r.code)) || typeof r.name !== 'string' || r.name.length > 120) throw new Error('invalid-world-response');
  const startsAt = integer(r.starts_at), endsAt = integer(r.ends_at);
  if (endsAt <= startsAt) throw new Error('invalid-world-response');
  return { code: String(r.code), name: r.name, startsAt, endsAt };
}
function parseOffer(value: unknown) {
  if (value == null) return null;
  const row = record(value);
  if (typeof row.code !== 'string' || !/^[a-z][a-z0-9-]{0,79}$/.test(row.code) ||
      typeof row.name !== 'string' || !row.name || row.name.length > 255) throw new Error('invalid-world-response');
  return { code: row.code, name: row.name, price: investmentAmount(row.unit_price), restore: integer(row.restore_hp, 1, 100) };
}
function parseStock(value: unknown) {
  if (value == null) return null;
  const row = record(value);
  const available = integer(row.available);
  const expiresAt = row.expires_at === null ? null : integer(row.expires_at, 1);
  if (typeof row.own !== 'boolean' || (available > 0) !== (expiresAt !== null)) throw new Error('invalid-world-response');
  return { available, expiresAt, own: row.own };
}
export function parseKitchen(value: unknown) {
  const row = record(value), meal = record(row.meal);
  if (typeof row.meal_used !== 'boolean' || meal.timezone !== 'Europe/Moscow') throw new Error('invalid-world-response');
  const stock = parseStock(row.servings);
  const elixir = row.elixir_offer == null ? null : record(row.elixir_offer);
  return { nodeId: integer(row.node_id, 1, 2147483647), current: window(meal.current), next: window(meal.next), used: row.meal_used,
    ...(row.aid == null ? {} : { aid: parseAid(row.aid, parseOffer(row.offer)?.price) }),
    ...(row.freight == null ? {} : { freight: parseFreight(row.freight) }),
    ...(row.pantry == null ? {} : { pantry: parsePantry(row.pantry) }), stock, offer: stock && (!stock.available || stock.own) ? null : parseOffer(row.offer), elixir: elixir && { price: investmentAmount(elixir.unit_price), seconds: integer(elixir.dose_seconds, 1) }, health: parseHealth(row.health), serverTime: integer(row.server_time) };
}
export async function loadKitchen(node: number) { return parseKitchen((await readApi(config.makeApiUrl(`v1/world/economy/kitchen/${node}`))).data); }
