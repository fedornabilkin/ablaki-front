import { computed, onScopeDispose, ref, watch, type Ref } from 'vue';
import { activityHistory, parseActivityPage, type Activity, type ActivityPage, type ActivityScope } from '@/services/api/worldActivity';
import { subscribeSocket } from '@/services/worldSocket';

export function useWorldActivity(scope: Ref<ActivityScope>, node: Ref<number | null>, session: Ref<number>, owner: Ref<number>) {
  const entries = ref(new Map<string, Activity>());
  const spotlight = ref<Activity | null>(null);
  const items = computed(() => {
    const rows = [...entries.value.values()];
    if (spotlight.value && !entries.value.has(spotlight.value.id)) rows.push(spotlight.value);
    return rows.sort((a, b) => b.cursor - a.cursor);
  });
  const freshIds = ref(new Set<string>());
  const next = ref<string | null>(null), loading = ref(false), error = ref(''), connected = ref(false);
  let generation = 0, controller = new AbortController(), cursor = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe = () => {};

  function clear() {
    entries.value.clear(); freshIds.value.clear(); next.value = null; spotlight.value = null; cursor = 0;
  }
  function markSeen(id: string) { freshIds.value.delete(id); }
  function accept(page: ActivityPage, live: boolean) {
    const previous = spotlight.value;
    for (const event of page.items) {
      if (live && event.cursor > cursor && previous?.id !== event.id && !entries.value.has(event.id)) freshIds.value.add(event.id);
      entries.value.set(event.id, event);
    }
    spotlight.value = page.spotlight ?? null;
    if (previous && previous.id !== spotlight.value?.id && !entries.value.has(previous.id)) markSeen(previous.id);
    const extra = spotlight.value;
    if (live && extra && extra.cursor > cursor && !entries.value.has(extra.id) && extra.id !== previous?.id) freshIds.value.add(extra.id);
    cursor = Math.max(cursor, page.cursor);
  }
  async function start() {
    const version = ++generation;
    unsubscribe(); controller.abort(); clearTimeout(timer);
    controller = new AbortController();
    const signal = controller.signal, selectedScope = scope.value, selectedNode = node.value;
    clear(); error.value = ''; connected.value = false; loading.value = false;
    if (selectedScope !== 'chronicle' && (!owner.value || (selectedScope !== 'personal' && selectedNode === null))) return;
    const current = () => version === generation && !signal.aborted;
    function receive(page: ActivityPage) {
      if (page.reset) { void start(); return; }
      error.value = ''; accept(page, true);
    }
    async function poll() {
      if (!current() || connected.value) return;
      if (document.visibilityState !== 'hidden') {
        try {
          const page = await activityHistory(selectedScope, selectedNode, signal, undefined, cursor);
          if (current() && !connected.value) receive(page);
        } catch (cause) {
          if (current() && !connected.value) {
            if ([401, 403, 404].includes(Number((cause as {response?: {status: number}})?.response?.status))) clear();
            error.value = 'Не удалось обновить события.';
          }
        }
      }
      if (current() && !connected.value) schedulePoll();
    }
    function schedulePoll() { clearTimeout(timer); timer = setTimeout(poll, 30000); }
    loading.value = true;
    try {
      const page = await activityHistory(selectedScope, selectedNode, signal);
      if (!current()) return;
      accept(page, false); next.value = page.next_cursor;
      schedulePoll();
      unsubscribe = subscribeSocket(selectedScope, () => selectedNode === null || selectedScope === 'personal' ? { after: cursor } : { node: selectedNode, after: cursor }, raw => {
        if (!current()) return;
        const batch = parseActivityPage(raw);
        connected.value = true; clearTimeout(timer); receive(batch);
      }, revoked => {
        if (!current()) return;
        connected.value = false;
        if (revoked) { clear(); error.value = 'Доступ к событиям изменился.'; }
        else schedulePoll();
      });
    } catch {
      if (current()) { error.value = 'Не удалось загрузить события.'; timer = setTimeout(start, 30000); }
    } finally { if (current()) loading.value = false; }
  }
  async function more() {
    if (!next.value || loading.value) return;
    const version = generation;
    loading.value = true;
    try {
      const page = await activityHistory(scope.value, node.value, controller.signal, next.value);
      if (version !== generation) return;
      for (const event of page.items) entries.value.set(event.id, event);
      next.value = page.next_cursor;
    } catch { if (version === generation) error.value = 'Не удалось загрузить историю.'; }
    finally { if (version === generation) loading.value = false; }
  }
  watch([scope, node, session, owner], start, { immediate: true });
  onScopeDispose(() => { generation++; unsubscribe(); controller.abort(); clearTimeout(timer); });
  return { items, freshIds, next, loading, error, connected, more, markSeen, reload: start };
}
