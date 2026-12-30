import type { StorageHeader, StorageItem, StorageView, TransferInput } from '@/services/api/worldStorage';
import { storageTransfer, type StorageMapContext } from './storageInteraction';
import type { WorldQuote } from './types';

export interface StoragePair { pack: StorageView; store: StorageView }

// A storage list may also contain the other premises of the campsite, portable chests and recovery.
export function atlasStores(list: StorageHeader[], node: number) {
  const packs = list.filter(h => h.kind === 'backpack' && h.node_id === null);
  if (packs.length !== 1) throw new Error('missing-backpack');
  const stores = list.filter(h => h.node_id !== null && (h.kind === 'stockpile' ||
    h.kind === 'placement' && h.node_id === node));
  stores.sort((a, b) => Number(a.kind === 'placement') - Number(b.kind === 'placement'));
  const local = stores.find(h => h.node_id === node && h.kind === 'stockpile')
    ?? (stores.length === 1 && stores[0].node_id === node ? stores[0] : undefined);
  return { pack: packs[0], stores, local };
}

export function sameStorage(header: StorageHeader, view: StorageView) {
  const actual = view.storage;
  return actual.id === header.id && actual.kind === header.kind && actual.node_id === header.node_id
    && actual.container_inventory_id === header.container_inventory_id;
}

export function matchesPair(pack: StorageHeader, store: StorageHeader, command: { path: string; body: Record<string, unknown> } | null) {
  if (command?.path !== '/storage/transfer') return false;
  const { source_storage_id: from, destination_storage_id: to } = command.body;
  return (pack.id === from && store.id === to)
    || (store.id === from && pack.id === to);
}

// Offer compatible stacks and one free slot. Stack limits and reservations are checked by preview.
// A map location is a deliberate choice, never an automatic fallback for a full warehouse.
export function transferPlaces(source: StorageView, item: StorageItem, target: StorageView, context?: StorageMapContext) {
  const places: { position: number; label: string }[] = [];
  if (target.storage.kind === 'placement') {
    if (!context || context.map.node_id !== target.storage.node_id) return [];
    const { bounds, map } = context;
    for (const { position } of target.slots) {
      if (position > bounds.width * bounds.height || !storageTransfer(source, item, target, position, 1, null, context)) continue;
      const x = bounds.x + (position - 1) % bounds.width;
      const y = bounds.y + Math.floor((position - 1) / bounds.width);
      if (map.equipment_cells?.some(p => p.x === x && p.y === y)) continue;
      if (map.centre_node_id && x === bounds.x + Math.floor(bounds.width / 2) && y === bounds.y + Math.floor(bounds.height / 2)) continue;
      places.push({ position, label: `Клетка ${x}, ${y}` });
    }
    return places;
  }
  const occupied = new Set<number>();
  for (const row of target.items) {
    occupied.add(row.position);
    if (row.position <= target.storage.capacity && row.item_id === item.item_id && !item.inner_storage_id && !row.inner_storage_id) {
      places.push({ position: row.position, label: `В стопку №${row.position} · ${row.quantity} шт.` });
    }
  }
  for (let position = 1; position <= target.storage.capacity; position++) {
    if (!occupied.has(position)) {
      places.push({ position, label: `Свободное место №${position}` });
      break;
    }
  }
  return places;
}

export function matchesTransfer(quote: WorldQuote, input: TransferInput, item: StorageItem, from: StorageView, to: StorageView) {
  const { terms, expected_revisions: revisions } = quote;
  const units = terms.instance_ids, owned = new Set(item.instances.map(unit => unit.id));
  return quote.expires_at > quote.server_time && terms.quantity === input.quantity
    && terms.destination_storage_id === input.destination_storage_id && terms.position === input.position
    && revisions['inventory:' + input.inventory_id] === item.revision
    && revisions['storage:' + from.storage.id] === from.storage.revision
    && revisions['storage:' + to.storage.id] === to.storage.revision
    && Array.isArray(units) && units.length === (item.instances.length ? input.quantity : 0)
    && new Set(units).size === units.length && units.every(id => owned.has(id))
    && (input.instance_id === null || units.includes(input.instance_id));
}
