import { onScopeDispose, ref, watch, type Ref } from 'vue';
import { useBudgetBalance, budgetRevision } from '@/store/budgets';
import { budget } from '@/services/api/simpleWorld';

/** Small, session-scoped read for conditional personal contributions. Commands recheck funds. */
export function useWorldBudget(node: Readonly<Ref<number | null>>, session: Readonly<Ref<number>>, revision?: Readonly<Ref<number>>) {
  const { available, begin } = useBudgetBalance(() => session.value, () => node.value);
  const error = ref('');
  let generation = 0;
  async function refresh() {
    const current = ++generation, id = node.value; error.value = '';
    if (id === null) return;
    const accept = begin();
    try { const result = await budget(id); if (current === generation) accept(result.available); }
    catch { if (current === generation) { accept(null); error.value = 'Не удалось проверить свободный бюджет.'; } }
  }
  watch([node, session], () => { void refresh(); }, { immediate: true, flush: 'sync' });
  watch(revision ? [revision, budgetRevision] : [budgetRevision], refresh);
  onScopeDispose(() => { generation++; });
  return { available, error, refresh };
}
