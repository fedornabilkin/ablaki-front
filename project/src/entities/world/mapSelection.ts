import type { MapPoint } from './coordinates';
import type { MapBounds } from './types';

export function withinMap(p: MapPoint, bounds: MapBounds): boolean {
  return p.x >= bounds.x && p.x < bounds.x + bounds.width && p.y >= bounds.y && p.y < bounds.y + bounds.height;
}

// A map link only preselects a coordinate. The loaded node determines access and state.
export function linkedCell(value: unknown, bounds?: MapBounds): MapPoint | undefined {
  if (!bounds || typeof value !== 'string' || !/^-?\d{1,7},-?\d{1,7}$/.test(value)) return;
  const [x, y] = value.split(',').map(Number);
  if (Math.abs(x) <= 1000000 && Math.abs(y) <= 1000000 && withinMap({ x, y }, bounds)) return { x, y };
}

export interface MapPricing { paid_cells: number; base_price: string; next_price: string; curve?: 'rings'; outer_ring_multiplier?: number; bulk_minimum: number; discount_bps: number; max_quantity: number; currency: 'Cr' }
export function requiredExplorerLevel(point: MapPoint): number { return Math.max(1, Math.min(3, Math.max(Math.abs(point.x), Math.abs(point.y)))); }
export function explorationPredecessors(point: MapPoint): MapPoint[] {
  const ring = Math.max(Math.abs(point.x), Math.abs(point.y)), cells: MapPoint[] = [];
  if (ring < 2) return cells;
  if (Math.abs(point.x) === ring) cells.push({ x: point.x - Math.sign(point.x), y: point.y });
  if (Math.abs(point.y) === ring) cells.push({ x: point.x, y: point.y - Math.sign(point.y) });
  return cells;
}
export function mapPurchase(pricing: MapPricing, cells: number | MapPoint[]) {
  const quantity = typeof cells === 'number' ? cells : cells.length;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > pricing.max_quantity) throw new Error('invalid-map-quantity');
  const base = BigInt(pricing.base_price.replace('.', '')), paid = BigInt(pricing.paid_cells);
  const units = Array.from({ length: quantity }, (_, i) => pricing.curve === 'rings'
    ? (() => { const ring = typeof cells === 'number' ? 1 : Math.max(1, Math.abs(cells[i].x), Math.abs(cells[i].y)); return base * BigInt(ring) * BigInt(ring > 1 ? pricing.outer_ring_multiplier ?? 1 : 1); })()
    : base * (paid + BigInt(i + 1)));
  const gross = units.reduce((sum, unit) => sum + unit, 0n);
  const discount = quantity >= pricing.bulk_minimum ? gross * BigInt(pricing.discount_bps) / 10000n : 0n;
  const decimal = (n: bigint) => `${n / 10000n}.${String(n % 10000n).padStart(4, '0')}`;
  let cumulative = 0n, discountBefore = 0n;
  const unitPrices = Array.from({ length: quantity }, (_, i) => {
    const unit = units[i]; cumulative += unit;
    const part = quantity >= pricing.bulk_minimum ? cumulative * BigInt(pricing.discount_bps) / 10000n : 0n;
    const net = decimal(unit - (part - discountBefore)); discountBefore = part; return net;
  });
  return { total: decimal(gross - discount), discount: decimal(discount), gross: decimal(gross), unitPrices };
}
export function selectMapCells(current: MapPoint[], point: MapPoint, anchor: MapPoint | null, mode: 'single' | 'toggle' | 'range', available: MapPoint[], limit = 100): MapPoint[] {
  const key = (p: MapPoint) => `${p.x}:${p.y}`;
  if (mode === 'single') return [point];
  if (mode === 'toggle') return current.some(p => key(p) === key(point)) ? current.filter(p => key(p) !== key(point)) : [...current, point].slice(0, limit);
  const from = anchor ?? point;
  const rectangle = available.filter(p => p.x >= Math.min(from.x, point.x) && p.x <= Math.max(from.x, point.x) && p.y >= Math.min(from.y, point.y) && p.y <= Math.max(from.y, point.y));
  return Array.from(new Map([...current, ...rectangle].map(p => [key(p), p])).values()).slice(0, limit);
}

/** Only real, unoccupied cells are included; fog and objects are never purchased by a marquee. */
export function mapAreaCells(from: MapPoint, to: MapPoint, cells: MapPoint[], occupied: MapPoint[], limit = 100): MapPoint[] {
  const occupiedKeys = new Set(occupied.map(p => `${p.x}:${p.y}`));
  return cells.filter(p => p.x >= Math.min(from.x, to.x) && p.x <= Math.max(from.x, to.x)
    && p.y >= Math.min(from.y, to.y) && p.y <= Math.max(from.y, to.y) && !occupiedKeys.has(`${p.x}:${p.y}`))
    .sort((a, b) => a.y - b.y || a.x - b.x).slice(0, limit);
}
