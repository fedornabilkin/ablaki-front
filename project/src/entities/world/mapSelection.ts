import type { MapPoint } from './coordinates';
import type { MapBounds, WorldMapData } from './types';

export type MapPick = 'tap' | 'single' | 'toggle' | 'range' | 'extend';

export function mapPick(event: Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>): MapPick {
  const additive = event.ctrlKey || event.metaKey;
  if (event.shiftKey) return additive ? 'extend' : 'range';
  return additive ? 'toggle' : 'tap';
}

export function withinMap(p: MapPoint, bounds: MapBounds): boolean {
  return p.x >= bounds.x && p.x < bounds.x + bounds.width && p.y >= bounds.y && p.y < bounds.y + bounds.height;
}

// Outside the first ring an explorable cell always borders purchased land.
// Shortcuts on a sparse board must never allocate width × height cells.
export function mapTargets(bounds: MapBounds, cells: WorldMapData['cells']): MapPoint[] {
  const points = new Map<string, MapPoint>();
  const add = (x: number, y: number) => {
    if (withinMap({ x, y }, bounds)) points.set(`${x},${y}`, { x, y });
  };
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) add(x, y);
  for (const { x, y, state } of cells) {
    add(x, y);
    if (state !== 'open') continue;
    add(x - 1, y); add(x + 1, y); add(x, y - 1); add(x, y + 1);
  }
  return [...points.values()].sort((a, b) => a.y - b.y || a.x - b.x);
}

// Walk only as far as the selection limit for unknown land. For known land
// the server already supplies the sparse list of matching coordinates.
export function mapRange(from: MapPoint, to: MapPoint, known: MapPoint[] | null, accepts: (p: MapPoint) => boolean, limit: number) {
  if (known) return mapAreaCells(from, to, known.filter(accepts), [], limit);
  const result: MapPoint[] = [];
  for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++) {
    for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) {
      if (accepts({ x, y })) result.push({ x, y });
      if (result.length >= limit) return result;
    }
  }
  return result;
}

// A map link only preselects a coordinate. The loaded node determines access and state.
export function linkedCell(value: unknown, bounds?: MapBounds): MapPoint | undefined {
  if (!bounds || typeof value !== 'string' || !/^-?\d{1,7},-?\d{1,7}$/.test(value)) return;
  const [x, y] = value.split(',').map(Number);
  if (Math.abs(x) <= 1000000 && Math.abs(y) <= 1000000 && withinMap({ x, y }, bounds)) return { x, y };
}

export function quotedCellPrice(map: WorldMapData, point: MapPoint): string | undefined {
  if (!map.can_expand || !map.exploration?.allowed) return;
  const ring = Math.max(1, Math.abs(point.x), Math.abs(point.y));
  return map.pricing?.single_prices?.find(p => p.ring === ring)?.price;
}
export interface MapPricing { single_prices?: { ring: number; price: string }[]; paid_cells: number; base_price: string; next_price: string; curve?: 'rings'; outer_ring_multiplier?: number; bulk_minimum: number; discount_bps: number; max_quantity: number; currency: 'Cr' }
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
export function selectMapCells(current: MapPoint[], point: MapPoint, mode: 'single' | 'toggle', limit = 100): MapPoint[] {
  const key = (p: MapPoint) => `${p.x}:${p.y}`;
  if (mode === 'single') return [point];
  return current.some(p => key(p) === key(point)) ? current.filter(p => key(p) !== key(point)) : [...current, point].slice(0, limit);
}

/** Only real, unoccupied cells are included; fog and objects are never purchased by a marquee. */
export function mapAreaCells(from: MapPoint, to: MapPoint, cells: MapPoint[], occupied: MapPoint[], limit = 100): MapPoint[] {
  const occupiedKeys = new Set(occupied.map(p => `${p.x}:${p.y}`));
  return cells.filter(p => p.x >= Math.min(from.x, to.x) && p.x <= Math.max(from.x, to.x)
    && p.y >= Math.min(from.y, to.y) && p.y <= Math.max(from.y, to.y) && !occupiedKeys.has(`${p.x}:${p.y}`))
    .sort((a, b) => a.y - b.y || a.x - b.x).slice(0, limit);
}
