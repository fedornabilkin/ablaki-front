import type { PackInput, ReachableHeader, StorageHeader, StorageItem, StorageView } from '@/services/api/worldStorage';
import type { WorldQuote } from './types';

export interface StoragePair { pack: StorageView; store: StorageView }

export function atlasStores(list: ReachableHeader[]) {
  const packs = list.filter(h => h.kind === 'backpack' && h.node_id === null);
  if (packs.length !== 1) throw new Error('missing-backpack');
  return { pack: packs[0], stores: list.filter(h => h.node_id !== null && h.kind === 'stockpile') };
}

export function sameStorage(header: StorageHeader, view: StorageView) {
  const actual = view.storage;
  return actual.id === header.id && actual.kind === header.kind && actual.node_id === header.node_id
    && actual.container_inventory_id === header.container_inventory_id;
}

export function matchesPair(pack: StorageHeader, store: StorageHeader, command: { path: string; body: Record<string, unknown> } | null) {
  if (command?.path !== '/storage/transfer' || !command.body.mode) return false;
  const { source_storage_id: from, destination_storage_id: to } = command.body;
  return (pack.id === from && store.id === to) || (store.id === from && pack.id === to);
}

export function matchesTransfer(quote: WorldQuote, input: PackInput, from: StorageHeader, to: StorageHeader, row?: StorageItem) {
  const { terms, expected_revisions: revisions } = quote;
  const moved = terms.quantity, left = terms.remaining_quantity;
  return quote.expires_at > quote.server_time && terms.mode === input.mode
    && terms.source_storage_id === from.id && terms.destination_storage_id === to.id
    && revisions['storage:' + from.id] === from.revision && revisions['storage:' + to.id] === to.revision
    && typeof moved === 'number' && Number.isSafeInteger(moved) && moved > 0
    && typeof left === 'number' && Number.isSafeInteger(left) && left >= 0
    && (input.mode === 'all' ? terms.inventory_id === undefined
      : !!row && terms.inventory_id === input.inventory_id && input.inventory_id === row.id
        && revisions['inventory:' + row.id] === row.revision && moved + left === row.quantity);
}
