import { descriptionField } from '@/entities/craft/itemDescription';
import { apiClient, readApi } from '@/services/httpClient';
import config from '@/config/config';
import { integer, record, parseWorldQuote } from './world';
import { parseRepair } from './classicCraft';
const kinds = ['backpack', 'chest', 'placement', 'recovery', 'stockpile'] as const;
export interface StorageHeader { id: number; kind: typeof kinds[number]; name: string; node_id: number | null; container_inventory_id: number | null; capacity: number; revision: number }
export interface EquipmentUnit { id: number; durability: number; max_durability: number; exposure_class: 'outdoor' | 'covered' | 'indoor' | 'carried' }
export interface StorageItem { description?: string; id: number; item_id: number; name: string; item_code?: string; icon: string; quantity: number; position: number; revision: number; instances: EquipmentUnit[]; inner_storage_id: number | null }
export interface StorageView { storage: StorageHeader; items: StorageItem[]; slots: { position: number; type: string; exposure_class: string; available: boolean }[]; container: { durability: number; max_durability: number } | null; location: { node_id: number; name: string } | null; total: number; currentPage: number; pageCount: number; pageSize: number; server_time: number; writable: boolean }
export type PackInput = { source_storage_id: number; destination_storage_id: number } &
  ({ mode: 'stack'; inventory_id: number } | { mode: 'all' });
export interface ReachableHeader extends StorageHeader { mini: boolean }
export interface TransferInput { inventory_id: number; source_storage_id: number; destination_storage_id: number; position: number; quantity: number; instance_id: number | null }
const invalid = (): never => { throw new Error('invalid-storage-response'); };
const text = (value: unknown, max = 255) => typeof value === 'string' && value.length <= max ? value : invalid();
const id = (value: unknown) => integer(value, 1, 2147483647);
const nullable = (value: unknown) => value === null ? null : id(value);
const list = <T>(value: unknown, parse: (entry: unknown) => T, max = 100): T[] => Array.isArray(value) && value.length <= max ? value.map(parse) : invalid();
const exposure = (value: unknown): EquipmentUnit['exposure_class'] => ['outdoor', 'covered', 'indoor', 'carried'].includes(String(value)) ? value as EquipmentUnit['exposure_class'] : invalid();
export function parseStorageHeader(value: unknown): StorageHeader {
  const r = record(value); if (!kinds.includes(r.kind as StorageHeader['kind'])) invalid();
  return { id: id(r.id), kind: r.kind as StorageHeader['kind'], name: text(r.name, 120), node_id: nullable(r.node_id), container_inventory_id: nullable(r.container_inventory_id), capacity: integer(r.capacity, 0, 10000), revision: id(r.revision) };
}
/** A container inventory row identifies exactly one chest, independent of list order. */
export function checkedStorageHeaders<T extends StorageHeader>(headers: T[]): T[] {
  const ids = new Set<number>(), containers = new Set<number>();
  for (const header of headers) {
    if (ids.has(header.id)) invalid();
    ids.add(header.id);
    if (header.container_inventory_id !== null) {
      if (containers.has(header.container_inventory_id)) invalid();
      containers.add(header.container_inventory_id);
    }
  }
  return headers;
}
export function parseStorageView(value: unknown): StorageView {
  const r = record(value), meta = record(r._meta);
  const items = list(r.items, value => {
    const i = record(value);
    const instances = list(i.instances, value => { const e = record(value); return { id: id(e.id), max_durability: integer(e.max_durability, 1), durability: integer(e.durability, 0, integer(e.max_durability, 1)), exposure_class: exposure(e.exposure_class) }; }, 10000);
    const quantity = integer(i.quantity, 1); if (instances.length && instances.length !== quantity) invalid();
    return { ...descriptionField(i.description), id: id(i.id), item_id: id(i.item_id), name: text(i.name, 120), ...(i.item_code == null ? {} : { item_code: text(i.item_code, 96) }), icon: text(i.icon, 64), quantity, position: id(i.position), revision: id(i.revision), instances, inner_storage_id: nullable(i.inner_storage_id) };
  });
  const slots = list(r.slots, value => { const s = record(value); if (typeof s.available !== 'boolean') invalid(); return { position: id(s.position), type: text(s.type, 24), exposure_class: exposure(s.exposure_class), available: s.available as boolean }; });
  const total = integer(meta.totalCount), pageSize = integer(meta.perPage, 1, 100), currentPage = integer(meta.currentPage, 1, 1000000), pageCount = integer(meta.pageCount);
  if (pageCount !== Math.ceil(total / pageSize) || items.length > pageSize || new Set(items.map(i => i.id)).size !== items.length || new Set(items.map(i => i.position)).size !== items.length) invalid();
  if (typeof r.writable !== 'boolean') invalid();
  const c = r.container === null ? null : record(r.container), l = r.location === null ? null : record(r.location);
  const container = c ? { durability: integer(c.durability, 0, integer(c.max_durability, 1)), max_durability: integer(c.max_durability, 1) } : null;
  const location = l ? { node_id: id(l.node_id), name: text(l.name, 120) } : null;
  return { storage: parseStorageHeader(r.storage), items, slots, container, location, total, pageSize, currentPage, pageCount, server_time: integer(r.server_time), writable: r.writable as boolean };
}
const url = (path: string) => config.makeApiUrl(`v1/world/${path}`);
export async function loadStorageList(node: number | null) {
  const r = record((await readApi(url('storages'), { params: node === null ? {} : { node_id: id(node) } })).data);
  return checkedStorageHeaders(list(r.items, parseStorageHeader, 200));
}
export async function loadStorage(storage: number, page = 1, signal?: AbortSignal) {
  const view = parseStorageView((await readApi(url(`storage/${id(storage)}`), { params: { page }, ...(signal && { signal }) })).data);
  if (view.storage.id !== storage || view.currentPage !== page) throw new Error('storage-changed');
  return view;
}
function sameGrid(first: StorageView, part: StorageView) {
  const a = first.storage, b = part.storage;
  return a.revision === b.revision && a.capacity === b.capacity && a.kind === b.kind && a.node_id === b.node_id
    && a.container_inventory_id === b.container_inventory_id && first.location?.node_id === part.location?.node_id
    && first.total === part.total && first.pageSize === part.pageSize && first.writable === part.writable;
}
/** A cell grid must not present items on another API page as empty destinations. */
export async function loadStorageContents(storage: number, signal?: AbortSignal): Promise<StorageView> {
  return completeGrid(await loadStorage(storage, 1, signal), signal);
}
async function completeGrid(first: StorageView, signal?: AbortSignal): Promise<StorageView> {
  const storage = first.storage.id;
  if (first.pageCount > 100) throw new Error('storage-too-large');
  const items = [...first.items];
  for (let page = 2; page <= first.pageCount; page += 5) {
    const pages = await Promise.all(Array.from({ length: Math.min(5, first.pageCount - page + 1) }, (_, i) => loadStorage(storage, page + i, signal)));
    if (pages.some(part => !sameGrid(first, part))) throw new Error('storage-changed');
    items.push(...pages.flatMap(part => part.items));
  }
  const inner = new Set<number>([storage]);
  for (const item of items) {
    if (item.inner_storage_id === null) continue;
    if (inner.has(item.inner_storage_id)) throw new Error('storage-changed');
    inner.add(item.inner_storage_id);
  }
  if (items.length !== first.total || new Set(items.map(item => item.position)).size !== items.length || new Set(items.map(item => item.id)).size !== items.length) throw new Error('storage-changed');
  return { ...first, items };
}
export async function loadReachableStores(selected?: number, signal?: AbortSignal) {
  const params = { scope: 'reachable', ...(selected !== undefined && { include_storage_id: id(selected) }) };
  const r = record((await readApi(url('storages'), { params, ...(signal && { signal }) })).data);
  if (r.scope !== 'reachable') invalid();
  const headers = checkedStorageHeaders(list(r.items, (value): ReachableHeader => {
    const header = parseStorageHeader(value), { mini } = record(value);
    if (header.container_inventory_id !== null || (header.kind === 'backpack'
      ? header.node_id !== null : header.kind !== 'stockpile' || header.node_id === null)) invalid();
    return { ...header, mini: typeof mini === 'boolean' ? mini : invalid() };
  }, 10000));
  // Old servers ignore include_storage_id. Only an absent field permits a separate read.
  if (r.included === undefined) return { headers, included: undefined };
  const checked = headers.find(h => h.kind === 'stockpile' && h.id === selected);
  if (r.included === null && !checked) return { headers, included: undefined };
  const first = parseStorageView(r.included);
  const actual = first.storage;
  if (!checked || first.currentPage !== 1 || actual.id !== checked.id || actual.node_id !== checked.node_id
    || actual.kind !== checked.kind || actual.container_inventory_id !== null
    || actual.capacity !== checked.capacity || actual.revision !== checked.revision) invalid();
  return { headers, included: await completeGrid(first, signal) };
}
export async function previewTransfer(input: TransferInput | PackInput) { return parseWorldQuote((await apiClient.post(url('storage/transfer-preview'), input)).data); }
export type PlacementGroup = 'equipment' | 'furnishing' | 'nature';
function placementGroup(value: unknown): PlacementGroup | null {
  return value === 'equipment' || value === 'furnishing' || value === 'nature' ? value : null;
}
export async function loadPlacementOptions(node: number, cell?: { x: number; y: number } | null) {
  const r = record((await readApi(url(`nodes/${id(node)}/placement-options`), cell ? { params: cell } : undefined)).data);
  if (r.node_id !== node) invalid();
  return list(r.items, value => {
    const i = record(value), p = i.input === null ? null : record(i.input);
    if (typeof i.available !== 'boolean' || i.available !== (p !== null) || (p && i.requires_crafting === true)) invalid();
    const input: TransferInput | null = p ? { inventory_id: id(p.inventory_id), source_storage_id: id(p.source_storage_id), destination_storage_id: id(p.destination_storage_id), position: id(p.position), quantity: integer(p.quantity, 1, 1), instance_id: nullable(p.instance_id) } : null;
    return { placement_group: placementGroup(i.placement_group), id: id(i.id), name: text(i.name, 120), description: descriptionField(i.description).description ?? '', ...(i.item_code == null ? {} : { item_code: text(i.item_code, 96) }), icon: text(i.icon, 64), quantity: integer(i.quantity, i.requires_crafting === true ? 0 : 1), available: i.available, input, unavailable_reason: i.unavailable_reason === undefined ? '' : text(i.unavailable_reason, 1000), requires_crafting: i.requires_crafting === true };
  }, 10000);
}
export async function previewChestRepair(storage: number, container: number) {
  const quote = parseWorldQuote((await apiClient.post(url('storage/chest-repair-preview'), { storage_id: id(storage), container_inventory_id: id(container) })).data);
  return { quote, repair: parseRepair(quote.terms.repair) };
}
export async function loadRecovery(page: number) {
  const r = record((await readApi(url('storage/recovery'), { params: { page: integer(page, 1, 1000000) } })).data), meta = record(r._meta);
  if (typeof r.writable !== 'boolean') invalid();
  const items = list(r.items, value => { const i = record(value); return { inventory_id: id(i.inventory_id), name: text(i.name, 120), quantity: integer(i.quantity, 1), node_id: id(i.node_id) }; }, 50);
  const total = integer(meta.totalCount), pageSize = integer(meta.perPage, 50, 50), currentPage = integer(meta.currentPage, 1, 1000000);
  if (integer(meta.pageCount) !== Math.ceil(total / pageSize) || new Set(items.map(i => i.inventory_id)).size !== items.length) invalid();
  return { items, total, pageSize, currentPage, recovery_storage_id: nullable(r.recovery_storage_id), writable: r.writable as boolean };
}
export async function previewRecovery(inventory: number) {
  const quote = parseWorldQuote((await apiClient.post(url('storage/recovery-preview'), { inventory_id: id(inventory) })).data), terms = quote.terms;
  if (terms.contents_preserved !== true || id(terms.inventory_id) !== inventory) invalid();
  return { quote, inventory_id: inventory, name: text(terms.name, 120), quantity: integer(terms.quantity, 1) };
}

export async function loadWorkshopTools(node: number) {
  const row = record((await readApi(url('storage/tool-repairs'), { params: { node_id:id(node) } })).data);
  if (row.node_id !== node) return invalid();
  return list(row.items, raw => {
    const unit=record(raw);
    return {id:id(unit.id), name:text(unit.name), maximum:id(unit.maximum), current:integer(unit.current,0), slot:id(unit.slot)};
  }, 10000);
}

export async function toolRepairQuote(node: number, instance: number) {
  const input = {node_id:id(node), instance_id:id(instance)};
  const quote = parseWorldQuote((await apiClient.post(url('storage/tool-repair-preview'), input)).data);
  const t=quote.terms;
  if (t.node_id !== node || t.instance_id !== instance || typeof t.cost_cr !== 'string' || !/^\d+\.\d{4}$/.test(t.cost_cr)) return invalid();
  const materials=list(t.materials, raw => {
    const m=record(raw);
    return {name:text(m.name), quantity:id(m.quantity)};
  });
  if (!materials.length) return invalid();
  return {input, quote, name:text(t.name), station:text(t.station), current:integer(t.current,0), maximum:id(t.maximum), price:t.cost_cr, materials};
}
