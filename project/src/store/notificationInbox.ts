import { createRequestKey } from '@/services/requestKey';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import { useStore } from 'vuex';
import { subscribeSocket } from '@/services/worldSocket';
import { notifications, notificationCount, parseInbox, readNotification, readAllNotifications, type Notification } from '@/services/api/notificationCenter';

export const useNotificationInbox = defineStore('notification-inbox', () => {
  const auth = useStore();
  const owner = computed(() => Number(auth.getters['auth/user']?.id ?? 0));
  const open = ref(false), count = ref(0), items = ref<Notification[]>([]), next = ref<string | null>(null);
  const loading = ref(false), writing = ref(false), loadError = ref(''), actionError = ref(''), change = ref(0);
  const readAllKey = ref<string | null>(null);
  let session = new AbortController(), request = 0, live = false, paged = false;
  let lastSnapshot = '';
  let pendingHead: ReturnType<typeof parseInbox> | null = null;
  let unsubscribe = () => {}, timer: ReturnType<typeof setInterval> | undefined;

  function applyHead(page: ReturnType<typeof parseInbox>) {
    const last = page.items.at(-1)?.id;
    const tail = paged && last !== undefined && items.value.some(item => item.id === last)
      ? items.value.filter(item => item.id < last) : [];
    items.value = [...page.items, ...tail];
    if (!tail.length) { next.value = page.next_cursor; paged = false; }
    count.value = page.unread_count;
  }
  async function load(more = false) {
    if (more && (!next.value || loading.value)) return;
    const current = ++request;
    pendingHead = null; loading.value = true; loadError.value = '';
    try {
      const page = await notifications(session.signal, more ? next.value! : undefined);
      if (current !== request) return;
      if (more) {
        const ids = new Set(items.value.map(item => item.id));
        items.value.push(...page.items.filter(item => !ids.has(item.id)));
        next.value = page.next_cursor; count.value = page.unread_count; paged = true;
      } else applyHead(page);
    } catch { if (current === request) loadError.value = 'Не удалось загрузить уведомления.'; }
    finally {
      if (current === request) {
        if (pendingHead) { applyHead(pendingHead); pendingHead = null; if (!more) loadError.value = ''; }
        loading.value = false;
      }
    }
  }
  async function refresh() {
    if (live || document.visibilityState === 'hidden' || writing.value) return;
    if (open.value) { await load(); return; }
    const { signal } = session;
    const current = request;
    try {
      const value = await notificationCount(signal);
      if (!signal.aborted && !live && current === request && count.value !== value) { count.value = value; change.value++; }
    } catch { /* Opening the panel gives the user a retry action. */ }
  }
  async function mark(item?: Notification) {
    if (writing.value) return;
    const { signal } = session;
    writing.value = true; actionError.value = '';
    try {
      if (item) {
        const result = await readNotification(item.id);
        if (signal.aborted) return;
        request++; loading.value = false;
        items.value = items.value.map(row => row.id === item.id ? result.item : row);
        count.value = result.unread_count; change.value++;
        return result.item.target;
      }
      readAllKey.value ??= createRequestKey();
      const result = await readAllNotifications(readAllKey.value);
      if (signal.aborted) return;
      readAllKey.value = null;
      request++; loading.value = false;
      count.value = result.unread_count; change.value++;
      paged = false;
      if (open.value) await load();
    } catch {
      if (!signal.aborted) actionError.value = item ? 'Не удалось отметить уведомление прочитанным.' : 'Не удалось прочитать все. Повторите запрос.';
    } finally { if (!signal.aborted) writing.value = false; }
  }

  watch(open, value => { if (value) { paged = false; void load(); } });
  watch([owner, () => auth.state.auth.revision], () => {
    unsubscribe(); clearInterval(timer); session.abort(); session = new AbortController();
    request++; open.value = false; count.value = 0; items.value = []; next.value = null;
    loading.value = false; writing.value = false; loadError.value = ''; actionError.value = ''; readAllKey.value = null;
    live = false; paged = false; lastSnapshot = ''; pendingHead = null;
    if (!owner.value) return;
    unsubscribe = subscribeSocket('inbox', () => ({}), raw => {
      const page = parseInbox(raw); live = true;
      const signature = JSON.stringify([page.unread_count, page.items.map(item => [item.id, item.read_at])]);
      if (signature !== lastSnapshot) { lastSnapshot = signature; change.value++; }
      count.value = page.unread_count;
      if (open.value) {
        if (loading.value) pendingHead = page;
        else { applyHead(page); loadError.value = ''; }
      }
    }, revoked => {
      live = false;
      if (revoked) { request++; loading.value = false; items.value = []; next.value = null; count.value = 0; lastSnapshot = ''; change.value++; }
    });
    void refresh(); timer = setInterval(refresh, 30000);
  }, { immediate: true, flush: 'sync' });
  onScopeDispose(() => { request++; session.abort(); clearInterval(timer); unsubscribe(); });
  return { owner, open, count, items, next, loading, writing, loadError, actionError, change, readAllKey, load, mark };
});
