import { descriptionField } from '@/entities/craft/itemDescription';
import { readApi } from '@/services/httpClient';
import config from '@/config/config';
import { integer, record } from './world';

export interface MarketFees { delivery: string; city: string; owner: string; withholding: string }
export interface MarketItem { stock?: { stock_revision: number; item_id: number }; category?: string; fees?: MarketFees; description?: string; item_code?: string; inventoryId: number; name: string; icon: string; quantity: number; buy: string; sell: string; base: string; bid: string }
export interface MarketState { direct?: boolean; categories?: string[]; nodeId?: number; daily?: { spent: string; maximum: string }; cityId: number; version: number; maximum: number; nextDelivery: number; reserve: string; buy: MarketItem[]; sell: MarketItem[]; buyRemaining: number; sellRemaining: number; sellGrossRemaining?: string; fees: { delivery: number; city: number; owner: number; sell: number } }
function money(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{1,16}\.\d{4}$/.test(value)) throw new Error('invalid-world-response');
  return value;
}
function items(value: unknown): MarketItem[] {
  if (!Array.isArray(value) || value.length > 2000) throw new Error('invalid-world-response');
  return value.map(value => {
    const r = record(value), p = record(r.prices);
    if (typeof r.name !== 'string' || r.name.length > 255 || (r.icon !== null && typeof r.icon !== 'string')) throw new Error('invalid-world-response');
    const fees = p.delivery_cr === undefined && p.sell_burn_cr === undefined ? undefined : {
      delivery: money(p.delivery_cr), city: money(p.city_cr), owner: money(p.owner_cr), withholding: money(p.sell_burn_cr),
    };
    return { ...(r.revision === undefined ? {} : { stock: { stock_revision: integer(r.revision, 1), item_id: integer(r.item_id, 1) } }), ...(typeof r.category === "string" ? { category:r.category } : {}), fees, ...descriptionField(r.description), inventoryId: integer(r.inventory_id, 1), ...(typeof r.item_code === 'string' ? { item_code: r.item_code } : {}), name: r.name, icon: r.icon || 'cubes', quantity: integer(r.quantity, 1), buy: money(p.buy_cr), sell: money(p.sell_cr), base: money(p.base_cr), bid: money(p.bid_cr) };
  });
}
export function parseMarket(value: unknown): MarketState {
  const r = record(value), m = record(r.market), buy = record(r.buy), sell = record(r.sell);
  const limits = record(buy.limits), sales = record(sell.limits);
  const daily = limits.spent_cr === undefined ? undefined : { spent: money(limits.spent_cr), maximum: money(limits.maximum_cr) };
  return { ...(m.direct === true ? { direct: true } : {}), ...(Array.isArray(r.categories) ? { categories:r.categories.filter(category => typeof category === 'string') } : {}), daily, nodeId: m.node_id === undefined ? undefined : integer(m.node_id, 1), cityId: integer(m.city_id, 1), version: integer(m.profile_version, 1), maximum: integer(m.max_quantity, 1, 100),
    nextDelivery: integer(m.next_delivery_at), reserve: money(m.buyback_available_cr), buy: items(buy.items), sell: items(sell.items),
    buyRemaining: integer(limits.remaining), sellRemaining: integer(sales.remaining),
    sellGrossRemaining: sales.gross_remaining_cr === undefined ? undefined : money(sales.gross_remaining_cr),
    fees: { delivery: integer(record(m.fees).delivery_bps, 0, 10000), city: integer(record(m.fees).city_bps, 0, 10000), owner: integer(record(m.fees).owner_bps, 0, 10000), sell: integer(record(m.fees).sell_burn_bps, 0, 10000) } };
}
export async function loadMarket(nodeId: number, signal?: AbortSignal) {
  const url = config.makeApiUrl(`v1/world/markets/${nodeId}`);
  return parseMarket((await readApi(url, signal ? { signal } : undefined)).data);
}
export function marketTotal(unit: string, quantity: number): string {
  const [whole, fraction] = unit.split('.');
  const units = (BigInt(whole) * 10000n + BigInt(fraction)) * BigInt(quantity);
  return `${units / 10000n}.${String(units % 10000n).padStart(4, '0')}`;
}

export async function stallGoods(node: number, signedIn: boolean, signal: AbortSignal) {
  let data;
  if (signedIn) {
    const listing = await loadMarket(node, signal);
    if (listing.nodeId !== node) throw new Error('invalid-market');
    data = { ...listing, items: listing.buy };
  } else {
    const response = await fetch(config.makeApiUrl('v1/world/atlas') + '?view=stalls&id=' + integer(node, 1),
      { credentials:'omit', cache:'no-store', signal });
    if (!response.ok) throw new Error('market-unavailable');
    data = record(await response.json());
  }
  if (!Array.isArray(data.categories) || !Array.isArray(data.items)) throw new Error('invalid-stall');
  const byCode = new Map<string, { item_code: string; name: string; category: string; quantity: number }>();
  for (const item of data.items) {
    const { item_code, category, name } = record(item);
    if (typeof item_code !== 'string' || typeof category !== 'string' || typeof name !== 'string') throw new Error('invalid-offer');
    byCode.set(item_code, { item_code, name, category, quantity: integer(item.quantity, 1) + (byCode.get(item_code)?.quantity ?? 0) });
  }
  return { items: [...byCode.values()], categories: data.categories, reserve: signedIn ? money(data.reserve) : undefined };
}
