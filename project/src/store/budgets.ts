import { computed, ref, shallowReactive, watch } from 'vue';
import type { loadNodeEconomy } from '@/services/api/worldEconomy';

type Balances = NonNullable<Awaited<ReturnType<typeof loadNodeEconomy>>['balances']>;
type Entry = { readers: number; accepted: number; complete: number; balances: Balances | null; available: string | null };

// Only mounted, authorised views hold references. Quotes, receipts and history are snapshots.
const entries = shallowReactive(new Map<string, Entry>());
const revision = ref(0);
let sequence = 0;
export const budgetRevision = computed(() => revision.value);
export function invalidateBudgets() { revision.value++; }
export function clearBudgets() { entries.clear(); }

export function useBudgetBalance(session: () => number, node: () => number | null | undefined) {
  const key = computed(() => node() ? session() + ':' + node() : '');
  function lookup(id: string) {
    const entry = entries.get(id) ?? shallowReactive({ readers: 0, accepted: 0, complete: 0, balances: null, available: null });
    if (!entries.has(id)) entries.set(id, entry);
    return entry;
  }
  watch(key, (id, _, cleanup) => {
    if (!id) return;
    const entry = lookup(id);
    entry.readers++;
    cleanup(() => { if (!--entry.readers && entries.get(id) === entry) entries.delete(id); });
  }, { immediate: true, flush: 'sync' });

  function begin() {
    const entry = key.value && lookup(key.value), request = ++sequence, version = revision.value;
    return (value: Balances | string | null) => {
      if (!entry || entries.get(key.value) !== entry || version !== revision.value) return;
      // A compact contribution check cannot replace a full statement or its permissions.
      if (typeof value === 'string') {
        if (request < entry.accepted || entry.balances) return;
        entry.accepted = request;
        entry.available = value;
        return;
      }
      if (request < entry.complete) return;
      entry.complete = request;
      entry.accepted = Math.max(request, entry.accepted);
      entry.balances = value;
      entry.available = value?.available ?? null;
    };
  }
  return { begin, available: computed(() => entries.get(key.value)?.available ?? null),
    balances: computed(() => entries.get(key.value)?.balances ?? null) };
}
