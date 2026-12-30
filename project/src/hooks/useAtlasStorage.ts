import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { WorldCommandRunner } from './useWorldCommand';
import type { StorageHeader, TransferInput } from '@/services/api/worldStorage';
import { loadStorageContents, loadStorageList, previewTransfer } from '@/services/api/worldStorage';
import { atlasStores, matchesPair, matchesTransfer, sameStorage, type StoragePair } from '@/entities/world/atlasStorage';
import { worldError } from '@/services/api/world';

interface StorageContext {
  nodeId: number; session: number; writable: boolean; revision: number; command: WorldCommandRunner;
}

export function useAtlasStorage(props: StorageContext) {
  const { busy, pending } = props.command;
  const stores = shallowRef<StorageHeader[]>([]), pair = shallowRef<StoragePair>();
  const loading = ref(false), sending = ref(false), error = ref(''), receipt = ref('');
  const canWrite = computed(() => !!(props.writable && pair.value?.pack.writable && pair.value.store.writable));
  const locked = computed(() => sending.value || busy.value);
  const ownPending = computed(() => !!pair.value && matchesPair(pair.value.pack.storage, pair.value.store.storage, pending.value));
  let generation = 0, action = 0, context = 0, chosen: number | undefined;
  async function load(id?: number, message = '') {
    const turn = ++generation;
    loading.value = true; error.value = ''; pair.value = undefined; stores.value = [];
    try {
      const headers = atlasStores(await loadStorageList(props.nodeId), props.nodeId);
      if (turn !== generation) return;
      stores.value = headers.stores;
      const resume = headers.stores.find(h => matchesPair(headers.pack, h, pending.value));
      const store = id === undefined ? resume || headers.local : headers.stores.find(h => h.id === id);
      chosen = store?.id;
      if (!store) {
        if (id !== undefined) error.value = 'Выбранное хранилище больше недоступно.';
        return;
      }
      const [pack, contents] = await Promise.all([loadStorageContents(headers.pack.id), loadStorageContents(store.id)]);
      if (turn !== generation) return;
      if (!sameStorage(headers.pack, pack) || !sameStorage(store, contents)) throw new Error('storage-changed');
      pair.value = { pack, store: contents };
      error.value = message;
    } catch (cause) {
      if (turn !== generation) return;
      stores.value = [];
      error.value = worldError(cause);
    } finally { if (turn === generation) loading.value = false; }
  }
  function refresh(id = chosen) {
    if (locked.value || loading.value) return;
    receipt.value = '';
    void load(id);
  }
  async function transfer(input?: TransferInput) {
    const current = pair.value;
    if (!current || !canWrite.value || locked.value || loading.value) return;
    if (input ? pending.value : !ownPending.value) return;
    const turn = ++action, initial = context;
    sending.value = true; error.value = ''; receipt.value = '';
    try {
      const from = current.pack.storage.id === input?.source_storage_id ? current.pack : current.store;
      const to = from === current.pack ? current.store : current.pack;
      const row = from.items.find(i => i.id === input?.inventory_id);
      let result;
      if (input) {
        if (!row || to.storage.id !== input.destination_storage_id || from.storage.id !== input.source_storage_id) return;
        const quote = await previewTransfer(input);
        if (turn !== action || pending.value || busy.value) return;
        if (initial !== context || !canWrite.value || !matchesTransfer(quote, input, row, from, to)) {
          await load(chosen, 'Содержимое изменилось. Выберите предмет заново.');
          return;
        }
        result = await props.command.submit('/storage/transfer', { ...input }, quote);
      } else {
        result = await props.command.retry();
      }
      if (turn !== action || pending.value) return;
      const failure = props.command.error.value;
      if (result) receipt.value = input && row
        ? `${row.name} ×${input.quantity} → ${to.storage.name}` : 'Перенос подтверждён.';
      await load(chosen, result ? '' : failure || 'Не удалось подтвердить перенос.');
    } catch (cause) {
      if (turn === action) await load(chosen, worldError(cause));
    } finally { if (turn === action) sending.value = false; }
  }
  watch([() => props.nodeId, () => props.session], () => {
    action++; sending.value = false; receipt.value = '';
    void load();
  }, { immediate: true, flush: 'sync' });
  // A permissions change invalidates a preview even if access returns before its response.
  watch([() => props.revision, () => props.writable], () => { context++; }, { flush: 'sync' });
  watch(() => props.revision, () => { if (!sending.value) void load(chosen); });
  onScopeDispose(() => { generation++; action++; });
  return { pair, stores, loading, sending, locked, pending, ownPending, canWrite, error, receipt, refresh, transfer };
}
