import { ref, watch, onScopeDispose, type Ref } from 'vue';
import { activityHistory, activityStream, type Activity, type ActivityScope } from '@/services/api/worldActivity';

export function useWorldActivity(scope: Ref<ActivityScope>, node: Ref<number | null>, session: Ref<number>, owner: Ref<number>) {
  const items = ref<Activity[]>([]), pending = ref<Activity[]>([]), next = ref<string | null>(null);
  const loading = ref(false), error = ref(''), connected = ref(false);
  let generation = 0, controller = new AbortController(), retry: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setTimeout> | undefined, cursor = 0, failures = 0;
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
    controller.abort(); controller = new AbortController(); clearTimeout(retry); clearTimeout(poll);
    const signal = controller.signal, selectedScope = scope.value, selectedNode = node.value;
    clear(); error.value = ''; connected.value = false; loading.value = false; failures = 0;
    if (!owner.value || (selectedScope !== 'personal' && selectedNode === null)) return;
    const current = () => version === generation && !signal.aborted;
    const refresh = async () => {
      if (!current() || document.visibilityState === 'hidden' || connected.value) return;
      try {
        const page = await activityHistory(selectedScope, selectedNode, signal, undefined, cursor);
        if (!current()) return;
        if (page.reset) { void start(); return; }
        error.value = ''; merge(page.items); cursor = page.cursor;
      } catch { if (current()) { clear(); error.value = 'Не удалось обновить события.'; } }
    };
    const polling = () => {
      poll = setTimeout(async () => { await refresh(); if (current()) polling(); }, 30000);
    };
    const connect = async () => {
      if (!current()) return;
      try {
        await activityStream(selectedScope, selectedNode, cursor, signal, (event, page) => {
          if (!current()) return;
          if (event === 'revoked') { clear(); controller.abort(); error.value = 'Доступ к событиям изменился.'; return; }
          if (event === 'disabled') { connected.value = false; return; }
          if (event === 'reset') { void start(); return; }
          if (page) { connected.value = true; failures = 0; error.value = ''; merge(page.items); cursor = page.cursor; }
        });
      } catch (cause) {
        if (!current()) return;
        connected.value = false;
        if (cause && typeof cause === 'object' && 'status' in cause && [401, 403, 404].includes(Number(cause.status))) {
          clear(); controller.abort(); error.value = 'Доступ к событиям изменился.'; return;
        }
        retry = setTimeout(() => { void connect(); }, Math.min(60000, 2000 * 2 ** Math.min(failures++, 5)));
      }
    };
    loading.value = true;
    try {
      const page = await activityHistory(selectedScope, selectedNode, signal);
      if (!current()) return;
      items.value = page.items; next.value = page.next_cursor; cursor = page.cursor;
      if (page.stream_enabled) void connect();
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
  onScopeDispose(() => { generation++; controller.abort(); clearTimeout(retry); clearTimeout(poll); });
  return { items, pending, next, loading, error, connected, more, apply, reload: start };
}
