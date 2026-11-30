import { ref, watch, onScopeDispose, type Ref } from 'vue';
import { activityHistory, parseActivityPage, type Activity, type ActivityScope } from '@/services/api/worldActivity';
import { subscribeSocket } from '@/services/worldSocket';

export function useWorldActivity(scope: Ref<ActivityScope>, node: Ref<number | null>, session: Ref<number>, owner: Ref<number>) {
  const items = ref<Activity[]>([]), pending = ref<Activity[]>([]), next = ref<string | null>(null);
  const loading = ref(false), error = ref(''), connected = ref(false);
  let generation = 0, controller = new AbortController(), retry: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setTimeout> | undefined, cursor = 0, unsubscribe = () => {};
  const merge = (rows: Activity[]) => {
    const seen = new Set([...items.value, ...pending.value].map(item => item.id));
    const merged = [...rows.filter(item => !seen.has(item.id)), ...pending.value].sort((a, b) => b.cursor - a.cursor);
    if (merged.length > 300) {
      controller.abort(); connected.value = false;
      error.value = 'Накопилось много событий. Обновите журнал, чтобы загрузить полную историю.';
      return;
    }
    pending.value = merged;
  };
  const apply = () => { items.value = [...pending.value, ...items.value].sort((a, b) => b.cursor - a.cursor); pending.value = []; };
  function clear() { items.value = []; pending.value = []; next.value = null; }
  async function start() {
    const version = ++generation;
    unsubscribe();
    controller.abort(); controller = new AbortController(); clearTimeout(retry); clearTimeout(poll);
    const signal = controller.signal, selectedScope = scope.value, selectedNode = node.value;
    clear(); error.value = ''; connected.value = false; loading.value = false;
    if (!owner.value || (selectedScope !== 'personal' && selectedNode === null)) return;
    const current = () => version === generation && !signal.aborted;
    const refresh = async () => {
      if (!current() || document.visibilityState === 'hidden' || connected.value) return;
      try {
        const page = await activityHistory(selectedScope, selectedNode, signal, undefined, cursor);
        if (!current() || connected.value) return;
        if (page.reset) { void start(); return; }
        error.value = ''; merge(page.items); cursor = page.cursor;
      } catch { if (current()) { clear(); error.value = 'Не удалось обновить события.'; } }
    };
    const polling = () => {
      poll = setTimeout(async () => { await refresh(); if (current()) polling(); }, 30000);
    };
    loading.value = true;
    try {
      const page = await activityHistory(selectedScope, selectedNode, signal);
      if (!current()) return;
      items.value = page.items; next.value = page.next_cursor; cursor = page.cursor;
      if (selectedScope !== 'personal') unsubscribe = subscribeSocket(selectedScope, () => ({ node: selectedNode!, after: cursor }), raw => {
        if (!current()) return;
        const batch = parseActivityPage(raw);
        if (batch.reset) { void start(); return; }
        connected.value = true; error.value = ''; merge(batch.items); cursor = Math.max(cursor, batch.cursor);
      }, revoked => {
        connected.value = false;
        if (current() && revoked) { clear(); error.value = 'Доступ к событиям изменился.'; }
      });
      polling();
    } catch { if (current()) { error.value = 'Не удалось загрузить события.'; retry = setTimeout(() => { void start(); }, 30000); } }
    finally { if (current()) loading.value = false; }
  }
  async function more() {
    if (!next.value || loading.value) return;
    const version = generation; loading.value = true;
    try {
      const page = await activityHistory(scope.value, node.value, controller.signal, next.value);
      if (version !== generation) return;
      const seen = new Set(items.value.map(item => item.id));
      items.value.push(...page.items.filter(item => !seen.has(item.id))); next.value = page.next_cursor;
    } catch { if (version === generation) error.value = 'Не удалось загрузить историю.'; }
    finally { if (version === generation) loading.value = false; }
  }
  watch([scope, node, session, owner], () => { void start(); }, { immediate: true });
  onScopeDispose(() => { generation++; unsubscribe(); controller.abort(); clearTimeout(retry); clearTimeout(poll); });
  return { items, pending, next, loading, error, connected, more, apply, reload: start };
}
