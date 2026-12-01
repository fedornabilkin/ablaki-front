<script setup lang="ts">
import { createRequestKey } from '@/services/requestKey';
import { computed, ref, watch, onScopeDispose, nextTick } from 'vue';
import { useStore } from 'vuex';
import { useRouter } from 'vue-router';
import { NButton, NPopover, NAlert, NCheckbox } from 'naive-ui';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { faBell } from '@fortawesome/free-solid-svg-icons';
import { subscribeSocket } from '@/services/worldSocket';
import { notifications, notificationCount, parseInbox, readNotification, readAllNotifications, notificationBadge, type Notification } from '@/services/api/notificationCenter';
import { notificationPreferences, configureNotification, type NotificationPreference } from '@/services/api/notificationCenter';
const router = useRouter(), panel = ref<HTMLElement | null>(null), preferences = ref<NotificationPreference[]>([]);
const categories: Record<string, string> = { construction: 'Строительство', cultivation: 'Урожай', production: 'Производство', npc: 'Работники', quest: 'Награды', progression: 'Развитие' };
const store = useStore(), owner = computed(() => Number(store.getters['auth/user']?.id ?? 0)), session = computed(() => Number(store.state.auth.revision));
const open = ref(false), count = ref(0), items = ref<Notification[]>([]), next = ref<string | null>(null), busy = ref(false), error = ref('');
const button = ref<InstanceType<typeof NButton> | null>(null);
let epoch = 0, controller = new AbortController(), interval: ReturnType<typeof setInterval>, requestKey: string | null = null, listEpoch = 0;
let unsubscribe = () => {}, live = false;
async function load(more = false) {
  const version = epoch, request = ++listEpoch; busy.value = true; error.value = '';
  try {
    const page = await notifications(controller.signal, more ? next.value ?? undefined : undefined);
    if (version !== epoch || request !== listEpoch) return;
    const ids = new Set(items.value.map(item => item.id));
    items.value = more ? [...items.value, ...page.items.filter(item => !ids.has(item.id))] : page.items;
    count.value = page.unread_count; next.value = page.next_cursor;
  } catch { if (version === epoch && request === listEpoch) error.value = 'Не удалось загрузить уведомления.'; }
  finally { if (version === epoch && request === listEpoch) busy.value = false; }
}
async function refresh() {
  if (live || !owner.value || document.visibilityState === 'hidden') return;
  if (open.value) { await load(); return; }
  const version = epoch;
  try { const value = await notificationCount(controller.signal); if (version === epoch && !live) count.value = value; }
  catch { /* The panel provides an explicit error and retry action. */ }
}
async function read(item: Notification) {
  if (busy.value) return;
  const version = epoch; busy.value = true; error.value = '';
  try {
    const result = await readNotification(item.id);
    if (version !== epoch) return;
    items.value = items.value.map(row => row.id === item.id ? result.item : row); count.value = result.unread_count;
    return result.item.target;
  } catch { if (version === epoch) error.value = 'Не удалось отметить уведомление прочитанным.'; }
  finally { if (version === epoch) busy.value = false; }
}
async function readAll() {
  if (busy.value) return;
  const version = epoch; busy.value = true; error.value = '';
  try {
    requestKey ??= createRequestKey();
    await readAllNotifications(requestKey);
    if (version !== epoch) return;
    requestKey = null; await load();
  } catch { if (version === epoch) error.value = 'Не удалось прочитать все. Повторите запрос.'; }
  finally { if (version === epoch) busy.value = false; }
}
function close() { open.value = false; void nextTick(() => button.value?.$el?.focus()); }
async function navigate(event: MouseEvent, item: Notification) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const target = await read(item);
  if (target) { close(); await router.push(target); }
}
async function loadPreferences() {
  const version = epoch;
  try { const result = await notificationPreferences(controller.signal); if (version === epoch) preferences.value = result; }
  catch { if (version === epoch) error.value = 'Не удалось загрузить настройки уведомлений.'; }
}
async function configure(preference: NotificationPreference, enabled: boolean) {
  if (busy.value) return;
  const version = epoch; busy.value = true;
  try { const result = await configureNotification(preference, enabled); if (version === epoch) preferences.value = result; }
  catch { if (version === epoch) error.value = 'Не удалось сохранить настройки. Обновите их и повторите.'; }
  finally { if (version === epoch) busy.value = false; }
}
watch(open, value => { if (value) { void load(); void nextTick(() => panel.value?.focus()); } });
watch([owner, session], () => {
  unsubscribe(); live = false;
  epoch++; listEpoch++; controller.abort(); controller = new AbortController();
  clearInterval(interval); requestKey = null; open.value = false; items.value = []; preferences.value = []; count.value = 0; next.value = null; error.value = ''; busy.value = false;
  if (owner.value) {
    unsubscribe = subscribeSocket('inbox', () => ({}), raw => {
      const page = parseInbox(raw); live = true; count.value = page.unread_count;
      if (open.value) {
        listEpoch++; busy.value = false; error.value = '';
        items.value = page.items; next.value = page.next_cursor;
      }
    }, revoked => {
      live = false;
      if (revoked) { count.value = 0; items.value = []; next.value = null; }
    });
    void refresh(); interval = setInterval(() => { void refresh(); }, 30000);
  }
}, { immediate: true });
onScopeDispose(() => { epoch++; unsubscribe(); controller.abort(); clearInterval(interval); });
</script>
<template lang="pug">
n-popover(v-if="owner" v-model:show="open" trigger="click" placement="bottom-end" :show-arrow="false")
  template(#trigger)
    n-button(ref="button" quaternary :aria-label="`Уведомления: ${count} непрочитанных`" :aria-expanded="open")
      font-awesome-icon(:icon="faBell")
      span.notification-badge(v-if="count") {{ notificationBadge(count) }}
  section.notification-panel(ref="panel" tabindex="-1" aria-label="Уведомления" @keydown.esc.stop.prevent="close")
    .notification-heading
      h2 Уведомления
      n-button(size="small" @click="close" aria-label="Закрыть уведомления") Закрыть
    n-alert(v-if="error" type="warning") {{ error }}
    n-button(v-if="error" :loading="busy" @click="load()") Повторить
    n-button(v-if="count || requestKey" :disabled="busy" @click="readAll") Прочитать все
    p(v-if="!items.length && !busy && !error") Уведомлений пока нет.
    article(v-for="item in items" :key="item.id" :class="{ unread: item.read_at === null }")
      small {{ categories[item.type] || item.type }} · {{ new Date(item.created_at * 1000).toLocaleString('ru-RU') }}
      strong {{ item.title }}
      p {{ item.body }}
      n-button(v-if="item.read_at === null" size="small" :disabled="busy" @click="read(item)") Прочитать
      router-link(v-if="item.target" :to="item.target" @click="navigate($event, item)") Перейти к событию
    n-button(v-if="next" :loading="busy" @click="load(true)") Показать ещё 30
    details
      summary(@click="loadPreferences") Настройки уведомлений
      p(v-for="preference in preferences" :key="preference.type")
        n-checkbox(:checked="preference.enabled" :disabled="busy" @update:checked="configure(preference, $event)") {{ categories[preference.type] || preference.type }}
</template>
<style scoped>
.notification-panel { width: min(25rem, calc(100vw - 3rem)); max-height: min(70vh, 40rem); overflow-y: auto; overflow-wrap: anywhere; }
.notification-heading { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
h2 { font-size: 1.1rem; }
article { padding: .8rem; margin-block: .5rem; border-bottom: 1px solid var(--border); }
article.unread { background: var(--primary-soft); }
strong, small { display: block; } small { color: var(--text-muted); } p { margin: .35rem 0; }
a { margin-left: .75rem; }
.notification-badge { margin-left: .3rem; font-size: .75rem; }
</style>
