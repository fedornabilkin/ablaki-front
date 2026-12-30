import { beforeEach, expect, it, vi } from 'vitest';
import { useAtlasStorage } from '../src/hooks/useAtlasStorage';
import { ref, h, type SetupContext } from 'vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import WorldObjectArt from '../src/components/pages/world/WorldObjectArt.vue';
import AtlasStorageDialog from '../src/components/pages/world/AtlasStorageDialog.vue';
import { atlasStores, matchesTransfer } from '../src/entities/world/atlasStorage';
import type { ReachableHeader as StorageHeader, StorageItem, StorageView } from '../src/services/api/worldStorage';

vi.mock('naive-ui', () => ({
  NPopover: { setup: (_: unknown, { slots }: SetupContext) => () => h('aside', slots.trigger?.()) },
}));
const toasts = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock('../src/hooks/useToasts', () => ({ useToasts: () => toasts }));
const api = vi.hoisted(() => ({ list: vi.fn(), load: vi.fn(), preview: vi.fn() }));
vi.mock('../src/services/api/worldStorage', () => ({
  loadReachableStores: async (...args: unknown[]) => ({ headers: await api.list(...args) }), loadStorageContents: api.load, previewTransfer: api.preview,
}));
vi.mock('../src/services/api/world', () => ({ worldError: () => 'Нет доступа' }));
vi.mock('../src/components/pages/world/AtlasObjectDialog.vue', () => ({
  default: (_: unknown, { slots }: any) => [slots['heading-extra']?.(), slots.default()],
}));
clientView(WorldObjectArt, 'components/pages/world/WorldObjectArt.vue');
clientView(AtlasStorageDialog, 'components/pages/world/AtlasStorageDialog.vue');

const header = (id: number, kind: StorageHeader['kind'], node_id: number | null): StorageHeader =>
  ({ id, mini: false, kind, node_id, revision: 3, name: kind, container_inventory_id: null, capacity: 2 });
const pack = header(8, 'backpack', null), stock = header(5, 'stockpile', 10);
const log: StorageItem = { id: 21, item_id: 7, name: 'Бревно', quantity: 3, revision: 2, position: 1,
  instances: [], icon: 'box', inner_storage_id: null };
const view = (storage: StorageHeader, items: StorageItem[] = []): StorageView => ({
  storage, items, writable: true, slots: [], total: items.length, container: null, location: null,
  currentPage: 1, pageSize: 100, pageCount: 1, server_time: 1,
});
const input = { mode: 'stack', inventory_id: 21, source_storage_id: 8, destination_storage_id: 5 } as const;
const quote = { quote_id: 'a'.repeat(32), expires_at: 20, server_time: 1,
  expected_revisions: { 'inventory:21': 2, 'storage:8': 3, 'storage:5': 3 },
  terms: { ...input, quantity: 3, remaining_quantity: 0 } };
beforeEach(() => {
  vi.resetAllMocks();
  api.list.mockResolvedValue([pack, stock]);
  api.load.mockImplementation(async id => id === 8 ? view(pack, [log]) : view(stock));
  api.preview.mockResolvedValue(quote);
});

async function open(pending = ref<any>(null), quick = false) {
  const session = ref(1), writable = ref(true), revision = ref(1), selected = ref(10);
  const command = { pending, busy: ref(false), error: ref(''), retry: vi.fn(), submit: vi.fn().mockResolvedValue({ packed: { quantity: 3, remaining: 0 } }) };
  let storage!: ReturnType<typeof useAtlasStorage>;
  const page = mountView({ setup() {
    storage = useAtlasStorage({ get scope() { return String(session.value); }, get selected() { return selected.value; },
      get writable() { return writable.value; }, get revision() { return revision.value; }, nodeId: 10, command: command as any });
    if (!quick) storage.show();
    return () => storage.open.value ? h(AtlasStorageDialog, { storage }) : h('span');
  } });
  const by = (label: string) => findView(page.root, n => n.props['aria-label']?.startsWith(label));
  const send = () => by('Бревно,')!.props.onClick({ detail: 0 });
  await flushView();
  return { ...page, command, by, send, session, writable, revision, selected, storage };
}

it('only lists stockpiles and requires one backpack', () => {
  const list = [pack, header(1, 'chest', null), stock, header(2, 'recovery', null), header(6, 'placement', 12)];
  expect(atlasStores(list)).toEqual({ pack, stores: [stock] });
  expect(() => atlasStores([stock])).toThrow();
});

it('moves one whole card and refreshes both panes only after a receipt', async () => {
  const t = await open();
  try {
    expect(api.load).toHaveBeenCalledTimes(2);
    expect(findView(t.root, n => ['form', 'input', 'select'].includes(n.tag))).toBeUndefined();
    t.by('Бревно,')!.props.onClick({ detail: 1 });
    expect(api.preview).not.toHaveBeenCalled();
    t.send(); t.send(); await flushView();
    expect(api.preview).toHaveBeenCalledExactlyOnceWith(input);
    expect(t.command.submit).toHaveBeenCalledExactlyOnceWith('/storage/transfer', input, quote);
    expect(api.load).toHaveBeenCalledTimes(4);
    expect(toasts.success).toHaveBeenCalledOnce();
    expect(toasts.success.mock.calls[0][0]().children).toBe('Перенесено 3 шт.');
    expect(viewText(t.root)).not.toContain('Перенесено');
  } finally { t.app.unmount(); }
});

it.each([true, false])('quick action is one command, no per-item reads, from bag %s', async bag => {
  const t = await open(ref(null), true);
  try {
    const all = { mode: 'all', source_storage_id: bag ? 8 : 5, destination_storage_id: bag ? 5 : 8 };
    api.preview.mockResolvedValueOnce({ ...quote, terms: { ...all, quantity: 7, remaining_quantity: 4 } });
    t.command.submit.mockResolvedValueOnce({ packed: { quantity: 7, remaining: 4 } });
    await Promise.all([t.storage.transfer(bag), t.storage.transfer(bag)]);
    expect(t.command.submit).toHaveBeenCalledExactlyOnceWith('/storage/transfer', all, expect.anything());
    expect(toasts.success.mock.calls[0][0]().children).toContain('Осталось 4 шт.');
    expect(api.load).not.toHaveBeenCalled();
  } finally { t.app.unmount(); }
});

it.each(['session', 'disabled', 'restored', 'revision', 'unmount'])('discards a late preview on %s', async mode => {
  const t = await open();
  let resolve!: (quote: unknown) => void;
  api.preview.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  t.send();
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
    t.send(); await flushView();
    expect(t.command.submit).not.toHaveBeenCalled();
    expect(toasts.error.mock.calls[0][0]().children).toContain('Содержимое или доступ изменились');
    api.list.mockRejectedValueOnce(new Error());
    t.revision.value++; await flushView();
    expect(viewText(t.root)).not.toContain('Бревно');
    expect(t.by('Количество')).toBeUndefined();
  } finally { t.app.unmount(); }
});

it('rejects different terms, totals or row identity and accepts partial capacity', () => {
  const valid = (q: typeof quote) => matchesTransfer(q, input, pack, stock, log);
  expect(valid(quote)).toBe(true);
  for (const change of [{ inventory_id: 2 }, { quantity: 2 }, { destination_storage_id: 6 }, { remaining_quantity: -1 }, { mode: 'all' }]) {
    expect(valid({ ...quote, terms: { ...quote.terms, ...change } })).toBe(false);
  }
  expect(valid({ ...quote, expires_at: 1 })).toBe(false);
  expect(valid({ ...quote, terms: { ...quote.terms, quantity: 1, remaining_quantity: 2 } })).toBe(true);
});

it.each([5, 6])('only reconciles a transfer for the displayed pair (%i)', async destination => {
  const t = await open(ref({ path: '/storage/transfer', body: { ...input, destination_storage_id: destination } }));
  try {
    const retry = findView(t.root, n => n.tag === 'button' && viewText(n).includes('Проверить перенос'));
    expect(!!retry).toBe(destination === 5);
    retry?.props.onClick(); retry?.props.onClick(); await flushView();
    expect(t.command.retry).toHaveBeenCalledTimes(destination === 5 ? 1 : 0);
    expect(api.preview).not.toHaveBeenCalled();
    expect(t.command.submit).not.toHaveBeenCalled();
  } finally { t.app.unmount(); }
});

it('keeps the receipt when the subsequent read fails without resending', async () => {
  const t = await open();
  try {
    api.load.mockRejectedValueOnce(new Error());
    t.send(); await flushView();
    expect(toasts.success).not.toHaveBeenCalled();
    expect(toasts.warning.mock.calls[0][0]().children).toBe('Перенесено 3 шт. Нет доступа');
    expect(viewText(t.root)).toContain('Нет доступа');
    expect(t.command.submit).toHaveBeenCalledTimes(1);
    expect(t.command.retry).not.toHaveBeenCalled();
  } finally { t.app.unmount(); }
});

it('does not open a different store when the selected warehouse disappears', async () => {
  const t = await open();
  try {
    api.list.mockResolvedValue([pack, header(6, 'stockpile', 10)]);
    t.revision.value++; await flushView();
    expect(viewText(t.root)).toContain('больше недоступен');
    t.revision.value++; await flushView();
    expect(t.storage.chosen.value).toBe(stock.id);
    expect(t.storage.pair.value).toBeUndefined();
    expect(api.load).toHaveBeenCalledTimes(2);
    expect(t.by('Бревно,')).toBeUndefined();
  } finally { t.app.unmount(); }
});

it('ignores a quick preview after map selection changes', async () => {
  const t = await open(ref(null), true);
  try {
    let finish!: (value: unknown) => void;
    api.preview.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const done = t.storage.transfer(true);
    t.selected.value = 19;
    finish({ ...quote, terms: { mode: 'all', source_storage_id: 8, destination_storage_id: 5, quantity: 3, remaining_quantity: 0 } });
    await done;
    expect(t.command.submit).not.toHaveBeenCalled();
    expect(t.storage.selected.value).toBeUndefined();
  } finally { t.app.unmount(); }
});

it('cancels a vertical drag and pointercancel, then accepts only a drop in the other column', async () => {
  const t = await open();
  try {
    const tile = t.by('Бревно,')!.props;
    const target = { getBoundingClientRect: () => ({ left: 100, top: 0, right: 280, bottom: 380 }) };
    const start = () => tile.onPointerdown({ isPrimary: true, button: 0, pointerId: 7, clientX: 44, clientY: 72,
      currentTarget: { setPointerCapture() {}, closest: () => ({ querySelector: () => target }) } });
    const drop = { pointerId: 7, clientX: 180, clientY: 112 };
    start(); tile.onPointerup({ ...drop, clientX: 45 });
    start(); tile.onPointermove(drop); tile.onPointercancel(); tile.onPointerup(drop);
    start(); tile.onPointerup({ ...drop, clientY: 501 });
    expect(api.preview).not.toHaveBeenCalled();
    start(); tile.onPointerup(drop); await flushView();
    expect(t.command.submit).toHaveBeenCalledExactlyOnceWith('/storage/transfer', input, quote);
  } finally { t.app.unmount(); }
});

it('keeps the panel and trigger while dropping stale rows and a late warehouse response', async () => {
  const other = { ...stock, id: 7, mini: true, node_id: 11, name: 'Навес · Склад' };
  api.list.mockResolvedValue([pack, stock, other]);
  const t = await open();
  try {
    const tab = t.by('Навес,')!;
    expect(viewText(tab)).toBe('');
    expect(findView(tab, n => n.tag === 'image')).toBeDefined();
    expect(t.by('Как переносить вещи')).toBeDefined();
    expect(viewText(t.root)).not.toContain('Перетащите');
    const columns = () => findView(t.root, n => n.props.class === 'columns');
    const shell = columns();
    let finish!: (view: StorageView) => void;
    api.load.mockImplementationOnce(() => new Promise(done => { finish = done; }));
    tab.props.onClick(); await flushView();
    expect(columns()).toBe(shell);
    expect(tab.props['aria-pressed']).toBe(true);
    expect(t.by('Бревно,')).toBeUndefined();
    expect(viewText(t.root)).toContain('Навес');
    expect(t.storage.loading.value).toBe(true);
    t.storage.choose(stock.id); await flushView();
    finish(view(other, [{ ...log, id: 99, name: 'Чужой остаток' }])); await flushView();
    expect(t.storage.pair.value?.store.storage.id).toBe(stock.id);
    expect(t.by('Чужой остаток')).toBeUndefined();
    expect(t.by('Бревно,')).toBeDefined();
  } finally { t.app.unmount(); }
});

it('holds the address until the receipt, announces a lost response and retries only explicitly', async () => {
  const other = header(7, 'stockpile', 11);
  api.list.mockResolvedValue([pack, stock, other]);
  const pending = ref<any>(null);
  const t = await open(pending);
  try {
    let finish!: () => void;
    t.command.submit.mockImplementationOnce(() => new Promise<void>(done => { finish = done; }));
    t.send(); await flushView();
    expect(viewText(t.root)).toContain('Переносим на склад');
    t.storage.choose(other.id);
    expect(t.storage.chosen.value).toBe(stock.id);
    t.send(); expect(api.preview).toHaveBeenCalledOnce();
    pending.value = { path: '/storage/transfer', body: input };
    finish(); await flushView();
    expect(toasts.warning.mock.calls[0][0]().props.role).toBe('alert');
    expect(toasts.success).not.toHaveBeenCalled();
    t.send(); await flushView();
    expect(t.command.submit).toHaveBeenCalledOnce();
    expect(t.command.retry).not.toHaveBeenCalled();
    t.command.retry.mockImplementationOnce(async () => {
      pending.value = null;
      return { packed: { quantity: 1, remaining: 2 } };
    });
    await t.storage.transfer();
    expect(toasts.success.mock.calls[0][0]().children).toBe('Перенесено 1 шт. Осталось 2 шт.');
    expect(t.command.retry).toHaveBeenCalledOnce();
    expect(api.preview).toHaveBeenCalledOnce();
  } finally { t.app.unmount(); }
});

it('announces a failed transfer without a success toast or a stale inline result', async () => {
  const t = await open();
  try {
    t.command.submit.mockImplementationOnce(async () => { t.command.error.value = 'Нет места'; });
    t.send(); await flushView();
    expect(toasts.error.mock.calls[0][0]().children).toBe('Нет места');
    expect(toasts.success).not.toHaveBeenCalled();
    expect(t.command.error.value).toBe('');
    expect(t.storage.sending.value).toBe(false);
  } finally { t.app.unmount(); }
});

it('checks reachability on each selection but keeps an unchanged backpack, even on a rapid return', async () => {
  const other = header(7, 'stockpile', 11);
  api.list.mockResolvedValue([pack, stock, other]);
  const t = await open();
  try {
    const bag = t.storage.pair.value?.pack;
    api.load.mockImplementation(async id => view(id === 7 ? other : stock));
    t.storage.choose(other.id); await flushView();
    expect(t.storage.pair.value?.pack).toBe(bag);
    expect(t.storage.pair.value?.store.storage.id).toBe(other.id);
    t.storage.choose(stock.id); t.storage.choose(other.id); t.storage.choose(stock.id); await flushView();
    expect(api.list).toHaveBeenCalledTimes(3);
    expect(api.load.mock.calls.map(args => args[0])).toEqual([8, 5, 7, 5]);
    expect(t.storage.pair.value?.pack).toBe(bag);
  } finally { t.app.unmount(); }
});

it.each([{ revision: 4 }, { capacity: 7 }, { id: 9 }])('discards a changed backpack on switch %o', async change => {
  const other = header(7, 'stockpile', 11), changed = { ...pack, ...change };
  api.list.mockResolvedValue([pack, stock, other]);
  const t = await open();
  try {
    api.list.mockResolvedValue([changed, stock, other]);
    api.load.mockImplementation(async id => view(id === 7 ? other : changed));
    t.storage.choose(other.id); await flushView();
    expect(t.storage.pair.value?.pack.storage).toEqual(changed);
    expect(t.by('Бревно,')).toBeUndefined();
    expect(api.load).toHaveBeenCalledTimes(4);
  } finally { t.app.unmount(); }
});

it('invalidates stale previews and reads both sides after an external inventory change', async () => {
  const t = await open();
  try {
    let done!: (value: unknown) => void;
    api.preview.mockImplementationOnce(() => new Promise(resolve => { done = resolve; }));
    t.send();
    t.storage.invalidate();
    done(quote); await flushView();
    expect(t.command.submit).not.toHaveBeenCalled();
    expect(api.load).toHaveBeenCalledTimes(4);
    const previous = t.storage.pair.value?.pack;
    t.storage.invalidate();
    await flushView();
    expect(t.storage.pair.value?.pack).not.toBe(previous);
    expect(t.storage.open.value).toBe(true);
    t.storage.close();
    t.storage.invalidate();
    await flushView();
    expect(api.load).toHaveBeenCalledTimes(6);
  } finally { t.app.unmount(); }
});
