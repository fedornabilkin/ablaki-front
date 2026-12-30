import { beforeEach, expect, it, vi } from 'vitest';
import { ref, h, type SetupContext } from 'vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import AtlasStorageDialog from '../src/components/pages/world/AtlasStorageDialog.vue';
import { atlasStores, matchesTransfer, transferPlaces } from '../src/entities/world/atlasStorage';
import type { StorageHeader, StorageItem, StorageView } from '../src/services/api/worldStorage';

vi.mock('naive-ui', () => ({
  NPopover: { setup: (_: unknown, { slots }: SetupContext) => () => h('aside', slots.trigger?.()) },
}));
const api = vi.hoisted(() => ({ list: vi.fn(), load: vi.fn(), preview: vi.fn() }));
vi.mock('../src/services/api/worldStorage', () => ({
  loadStorageList: api.list, loadStorageContents: api.load, previewTransfer: api.preview,
}));
vi.mock('../src/services/api/world', () => ({ worldError: () => 'Нет доступа' }));
vi.mock('../src/components/pages/world/AtlasObjectDialog.vue', () => ({
  default: (_: unknown, { slots }: any) => slots.default(),
}));
clientView(AtlasStorageDialog, 'components/pages/world/AtlasStorageDialog.vue');

const header = (id: number, kind: StorageHeader['kind'], node_id: number | null): StorageHeader =>
  ({ id, kind, node_id, revision: 3, name: kind, container_inventory_id: null, capacity: 2 });
const pack = header(8, 'backpack', null), stock = header(5, 'stockpile', 10);
const log: StorageItem = { id: 21, item_id: 7, name: 'Бревно', quantity: 3, revision: 2, position: 1,
  instances: [], icon: 'box', inner_storage_id: null };
const view = (storage: StorageHeader, items: StorageItem[] = []): StorageView => ({
  storage, items, writable: true, slots: [], total: items.length, container: null, location: null,
  currentPage: 1, pageSize: 100, pageCount: 1, server_time: 1,
});
const input = { inventory_id: 21, quantity: 1, instance_id: null, position: 1, source_storage_id: 8, destination_storage_id: 5 };
const quote = { quote_id: 'a'.repeat(32), expires_at: 20, server_time: 1,
  expected_revisions: { 'inventory:21': 2, 'storage:8': 3, 'storage:5': 3 },
  terms: { destination_storage_id: 5, quantity: 1, position: 1, instance_ids: [] } };
beforeEach(() => {
  vi.resetAllMocks();
  api.list.mockResolvedValue([pack, stock]);
  api.load.mockImplementation(async id => id === 8 ? view(pack, [log]) : view(stock));
  api.preview.mockResolvedValue(quote);
});

async function open(pending = ref<any>(null)) {
  const session = ref(1), writable = ref(true), revision = ref(1);
  const command = { pending, busy: ref(false), error: ref(''), retry: vi.fn(), submit: vi.fn().mockResolvedValue({}) };
  const page = mountView(AtlasStorageDialog, () => ({ nodeId: 10, session: session.value,
    writable: writable.value, revision: revision.value, label: 'Дом', command, map: { node_id: 10 } }));
  const by = (label: string) => findView(page.root, n => n.props['aria-label']?.startsWith(label));
  const form = () => findView(page.root, n => n.tag === 'form');
  const select = async () => { by('Бревно,')!.props.onClick(); await flushView(); };
  const send = () => form()!.props.onSubmit({ preventDefault() {} });
  await flushView();
  return { ...page, command, by, select, send, session, writable, revision };
}

it('prefers the object storage and never assumes that the first neighbouring store is this one', () => {
  const map = header(4, 'placement', 10), other = header(3, 'stockpile', 12);
  const list = [other, pack, header(1, 'chest', null), header(2, 'recovery', null), map, header(6, 'placement', 12)];
  expect(atlasStores(list, 10)).toEqual({ pack, stores: [other, map], local: undefined });
  expect(atlasStores([...list, stock], 10).local).toEqual(stock);
  expect(() => atlasStores([stock], 10)).toThrow();
});

it('offers a compatible stack at capacity, never an overflow slot or a reserved map cell', () => {
  const full = view(stock, [{ ...log, id: 2, item_id: 8 }, { ...log, id: 3, position: 2 }]);
  expect(transferPlaces(view(pack, [log]), log, full).map(p => p.position)).toEqual([2]);
  expect(transferPlaces(view(pack), { ...log, item_id: 9 }, full)).toEqual([]);
  const map = view(header(6, 'placement', 10));
  map.slots = [1, 2].map(position => ({ position, available: true, type: '', exposure_class: 'outdoor' }));
  expect(transferPlaces(view(pack, [log]), log, map)).toEqual([]);
  const bounds = { width: 2, height: 1, x: -1, y: 0 };
  const cells = [-1, 0].map(x => ({ x, y: 0, state: 'open' as const }));
  const context = { bounds, map: { node_id: 10, bounds, cells, items: [], equipment_cells: [{ x: -1, y: 0 }] } };
  expect(transferPlaces(view(pack, [log]), log, map, context).map(p => p.position)).toEqual([2]);
});

it('sends one exact row and refreshes both panes only after a receipt', async () => {
  const t = await open();
  try {
    expect(api.load).toHaveBeenCalledTimes(2);
    await t.select();
    expect(api.preview).not.toHaveBeenCalled();
    t.send(); t.send(); await flushView();
    expect(api.preview).toHaveBeenCalledExactlyOnceWith(input);
    expect(t.command.submit).toHaveBeenCalledExactlyOnceWith('/storage/transfer', input, quote);
    expect(api.load).toHaveBeenCalledTimes(4);
    expect(viewText(t.root)).toContain('Бревно ×1');
  } finally { t.app.unmount(); }
});

it.each(['session', 'disabled', 'restored', 'revision', 'unmount'])('discards a late preview on %s', async mode => {
  const t = await open();
  let resolve!: (quote: unknown) => void;
  api.preview.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  await t.select(); t.send();
  if (mode === 'session') t.session.value++;
  if (mode === 'disabled' || mode === 'restored') t.writable.value = false;
  if (mode === 'restored') { await flushView(); t.writable.value = true; }
  if (mode === 'revision') t.revision.value++;
  if (mode === 'unmount') t.app.unmount();
  await flushView(); resolve(quote); await flushView();
  expect(t.command.submit).not.toHaveBeenCalled();
  if (mode !== 'unmount') t.app.unmount();
});

it('refuses a stale revision and removes all private rows after access denial', async () => {
  const t = await open();
  try {
    api.preview.mockResolvedValueOnce({ ...quote, expected_revisions: { ...quote.expected_revisions, 'storage:8': 7 } });
    await t.select(); t.send(); await flushView();
    expect(t.command.submit).not.toHaveBeenCalled();
    expect(viewText(t.root)).toContain('Содержимое изменилось');
    api.list.mockRejectedValueOnce(new Error());
    t.revision.value++; await flushView();
    expect(viewText(t.root)).not.toContain('Бревно');
    expect(t.by('Количество')).toBeUndefined();
  } finally { t.app.unmount(); }
});

it('rejects different quote terms, expiry and a different tool instance', () => {
  const valid = (q: typeof quote) => matchesTransfer(q, input, log, view(pack), view(stock));
  expect(valid(quote)).toBe(true);
  for (const change of [{ position: 2 }, { quantity: 3 }, { destination_storage_id: 6 }]) {
    expect(valid({ ...quote, terms: { ...quote.terms, ...change } })).toBe(false);
  }
  expect(valid({ ...quote, expires_at: 1 })).toBe(false);
  const tool = { ...log, instances: [1, 2].map(id => ({ id, durability: 5, max_durability: 10, exposure_class: 'carried' as const })) };
  expect(matchesTransfer({ ...quote, terms: { ...quote.terms, instance_ids: [2] } },
    { ...input, instance_id: 1 }, tool, view(pack), view(stock))).toBe(false);
});

it.each([5, 6])('only reconciles a transfer for the displayed pair (%i)', async destination => {
  const t = await open(ref({ path: '/storage/transfer', body: { ...input, destination_storage_id: destination } }));
  try {
    const retry = findView(t.root, n => n.tag === 'button' && viewText(n).includes('Проверить результат'));
    expect(!!retry).toBe(destination === 5);
    retry?.props.onClick(); retry?.props.onClick(); await flushView();
    expect(t.command.retry).toHaveBeenCalledTimes(destination === 5 ? 1 : 0);
    expect(api.preview).not.toHaveBeenCalled();
    expect(t.command.submit).not.toHaveBeenCalled();
  } finally { t.app.unmount(); }
});

it('retains the confirmed receipt when the subsequent read fails and retries only the read', async () => {
  const t = await open();
  try {
    api.load.mockRejectedValueOnce(new Error());
    await t.select(); t.send(); await flushView();
    expect(viewText(t.root)).toContain('Бревно ×1');
    expect(viewText(t.root)).toContain('Нет доступа');
    expect(t.by('Количество')).toBeUndefined();
    t.by('Обновить хранилище')!.props.onClick(); await flushView();
    expect(t.command.submit).toHaveBeenCalledTimes(1);
    expect(api.preview).toHaveBeenCalledTimes(1);
    expect(t.command.retry).not.toHaveBeenCalled();
    expect(viewText(t.root)).not.toContain('Нет доступа');
  } finally { t.app.unmount(); }
});

it('does not open a different store when the selected warehouse disappears', async () => {
  const t = await open();
  try {
    api.list.mockResolvedValueOnce([pack, header(6, 'stockpile', 10)]);
    t.by('Обновить хранилище')!.props.onClick(); await flushView();
    expect(viewText(t.root)).toContain('больше недоступно');
    expect(api.load).toHaveBeenCalledTimes(2);
    expect(t.by('Бревно,')).toBeUndefined();
  } finally { t.app.unmount(); }
});
