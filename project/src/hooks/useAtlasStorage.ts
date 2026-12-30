import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { WorldCommandRunner } from './useWorldCommand';
import type { PackInput, StorageItem } from '@/services/api/worldStorage';
import { loadStorageContents, loadReachableStores, previewTransfer } from '@/services/api/worldStorage';
import { atlasStores, matchesPair, matchesTransfer, sameStorage, type StoragePair } from '@/entities/world/atlasStorage';
import { worldError } from '@/services/api/world';

interface StorageContext {
  scope: string; selected?: number; nodeId?: number; writable: boolean; revision?: number; command: WorldCommandRunner;
}

export function useAtlasStorage(props: StorageContext) {
  const { busy, pending } = props.command;
  const headers = shallowRef<ReturnType<typeof atlasStores>>(), pair = shallowRef<StoragePair>();
  const open = ref(false), chosen = ref<number>();
  const loading = ref(false), sending = ref(false), error = ref(''), receipt = ref('');
  const stores = computed(() => headers.value?.stores ?? []);
  const selected = computed(() => stores.value.find(h => h.node_id === props.selected));
  const locked = computed(() => sending.value || busy.value);
  const writable = computed(() => props.writable && (!open.value || !!(pair.value?.pack.writable && pair.value.store.writable)));
  const ownPending = computed(() => open.value
    ? !!pair.value && matchesPair(pair.value.pack.storage, pair.value.store.storage, pending.value)
    : !!headers.value && !!selected.value && matchesPair(headers.value.pack, selected.value, pending.value));
  let generation = 0, action = 0, context = 0, listedAt = 0;

  async function load(id?: number, message = '') {
    const turn = ++generation;
    loading.value = true; error.value = '';
    if (!open.value || pair.value?.store.storage.id !== id) pair.value = undefined;
    try {
      const list = atlasStores(await loadReachableStores());
      if (turn !== generation) return;
      headers.value = list; listedAt = Date.now();
      if (!open.value) { error.value = message; return; }
      const store = id !== undefined ? list.stores.find(h => h.id === id) :
        list.stores.find(h => matchesPair(list.pack, h, pending.value))
        ?? selected.value ?? list.stores.find(h => h.node_id === props.nodeId) ?? list.stores[0];
      chosen.value = store?.id;
      if (!store) {
        pair.value = undefined;
        error.value = id === undefined ? '' : 'Склад больше недоступен.';
        return;
      }
      const [pack, contents] = await Promise.all([loadStorageContents(list.pack.id), loadStorageContents(store.id)]);
      if (turn !== generation) return;
      if (!sameStorage(list.pack, pack) || !sameStorage(store, contents)) throw new Error('storage-changed');
      pair.value = { pack, store: contents };
      error.value = message;
    } catch (cause) {
      if (turn !== generation) return;
      headers.value = undefined; pair.value = undefined;
      error.value = worldError(cause);
    } finally { if (turn === generation) loading.value = false; }
  }

  function show(id?: number) {
    if (sending.value || !props.nodeId) return;
    receipt.value = ''; open.value = true;
    void load(id);
  }
  function close() {
    generation++; action++; context++;
    open.value = false; loading.value = false; sending.value = false;
    chosen.value = undefined; pair.value = undefined; error.value = ''; receipt.value = '';
  }
  function choose(id: number) {
    if (locked.value || id === chosen.value || !stores.value.some(h => h.id === id)) return;
    receipt.value = ''; chosen.value = id;
    void load(id);
  }

  // With the sheet closed, quick actions use only the selected store's checked header.
  async function transfer(fromPack?: boolean, row?: StorageItem) {
    if (!writable.value || locked.value || loading.value) return;
    const retry = fromPack === undefined;
    if (retry ? !ownPending.value : pending.value) return;
    const current = pair.value;
    const bag = open.value ? current?.pack.storage : headers.value?.pack;
    const store = open.value ? current?.store.storage : selected.value;
    if (!bag || !store || (!retry && open.value !== !!row)) return;
    if (row && !(fromPack ? current?.pack : current?.store)?.items.includes(row)) return;
    const turn = ++action, initial = context;
    sending.value = true; error.value = ''; receipt.value = '';
    try {
      const from = fromPack ? bag : store, to = fromPack ? store : bag;
      let result;
      if (retry) {
        result = await props.command.retry();
      } else {
        const input: PackInput = { source_storage_id: from.id, destination_storage_id: to.id,
          ...(row ? { mode: 'stack', inventory_id: row.id } as const : { mode: 'all' } as const) };
        const quote = await previewTransfer(input);
        if (turn !== action || pending.value || busy.value) return;
        if (initial !== context || !writable.value || !matchesTransfer(quote, input, from, to, row)) {
          await load(chosen.value, 'Содержимое или доступ изменились. Повторите перенос.');
          return;
        }
        result = await props.command.submit('/storage/transfer', { ...input }, quote);
      }
      if (turn !== action || pending.value) return;
      const moved = result?.packed;
      if (moved) receipt.value = 'Перенесено ' + moved.quantity + ' шт.' + (moved.remaining ? ' Осталось ' + moved.remaining + ' шт.' : '');
      await load(chosen.value, result ? '' : props.command.error.value || 'Не удалось подтвердить перенос.');
    } catch (cause) {
      if (turn === action) await load(chosen.value, worldError(cause));
    } finally { if (turn === action) sending.value = false; }
  }

  watch(() => props.scope, () => { close(); headers.value = undefined; }, { flush: 'sync' });
  watch([() => props.selected, () => props.scope, () => props.revision], ([, , revision], [, , prior]) => {
    if (!open.value) {
      error.value = ''; receipt.value = '';
      if (revision !== prior) listedAt = 0;
      if (props.selected && !sending.value && !loading.value && (!headers.value || Date.now() - listedAt > 15000)) void load();
    } else if (!sending.value) void load(chosen.value);
  }, { immediate: true });
  watch([() => props.revision, () => props.writable, () => props.selected], () => { context++; }, { flush: 'sync' });
  onScopeDispose(() => { generation++; action++; });
  return { pair, stores, open, selected, chosen, loading, sending, locked, pending, ownPending, writable,
    error, receipt, show, close, choose, transfer };
}
export type AtlasStorage = ReturnType<typeof useAtlasStorage>;
