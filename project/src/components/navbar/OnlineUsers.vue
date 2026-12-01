<script setup lang="ts">
import AppDialog from '@/components/AppDialog.vue';
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { NButton, NModal } from 'naive-ui';
import UserList from '@/components/user/UserList.vue';
import RequestState from '@/components/RequestState.vue';
import { usePageRequest } from '@/hooks/usePageRequest';
import { onlineUsers, type RecordData } from '@/services/api/portal';
import { createPresenceHeartbeat, heartbeat, onlineCount, parseOnlineCount } from '@/services/api/header';
import { subscribeSocket } from '@/services/worldSocket';
const store = useStore();
const count = ref<number | null>(null);
const windowSeconds = ref<number | null>(null);
const authenticated = computed(() => !!store.getters['auth/isAuthenticated']);
const show = ref(false);
const { data, loading, error, refresh } = usePageRequest(() => show.value ? onlineUsers() : Promise.resolve([]), [] as RecordData[], [show]);
let disposed = false;
let lastActivity = Date.now();
let unsubscribe = () => {}, live = false;
let countPending = false;
let lastCount = Number.NEGATIVE_INFINITY;
let timer: ReturnType<typeof setInterval> | undefined;
async function refreshCount() {
  if (live || disposed || countPending || document.visibilityState !== 'visible' || Date.now() - lastCount < 60_000) return;
  countPending = true; lastCount = Date.now();
  try {
    const result = await onlineCount();
    if (!disposed && !live) { count.value = result.count; windowSeconds.value = result.windowSeconds; }
  } catch { /* Keep the last count through temporary network failures. */ }
  finally { countPending = false; }
}
const ping = createPresenceHeartbeat(async visit => {
  const revision = store.state.auth.revision;
  const result = await heartbeat(visit);
  if (!disposed && revision === store.state.auth.revision) { count.value = result.count; windowSeconds.value = result.windowSeconds; }
});
function pulse(visit = false) {
  if (disposed || (live && !visit)) return;
  const visible = document.visibilityState === 'visible';
  const active = authenticated.value && visible && Date.now() - lastActivity < 300_000;
  if (active) {
    void ping(true, visit).catch(() => { /* The next heartbeat will refresh the count. */ });
  } else void refreshCount();
}
function activity() { lastActivity = Date.now(); pulse(true); }
function visibilityChanged() { if (document.visibilityState === 'visible') activity(); }
watch(authenticated, () => { if (authenticated.value) activity(); });
watch([() => store.getters['auth/user']?.id, () => store.state.auth.revision], ([owner]) => {
  unsubscribe(); live = false;
  if (owner) unsubscribe = subscribeSocket('online', () => ({}), raw => {
    const data = parseOnlineCount(raw); live = true; count.value = data.count; windowSeconds.value = data.windowSeconds;
  }, () => { live = false; });
}, { immediate: true });
onMounted(() => {
  pulse(true);
  timer = setInterval(pulse, 60_000);
  document.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('pointerdown', activity, { passive: true });
  window.addEventListener('keydown', activity);
  window.addEventListener('scroll', activity, { passive: true });
});
onScopeDispose(() => {
  disposed = true;
  unsubscribe();
  if (timer !== undefined) clearInterval(timer);
  document.removeEventListener('visibilitychange', visibilityChanged);
  window.removeEventListener('pointerdown', activity);
  window.removeEventListener('keydown', activity);
  window.removeEventListener('scroll', activity);
});
</script>
<template lang="pug">
n-button.online-button(quaternary @click="show = true" title="Пользователи онлайн" :aria-label="count === null ? 'Посмотреть пользователей онлайн' : 'Онлайн: ' + count + '. Посмотреть пользователей'")
  template(#icon)
    font-awesome-icon(icon="users" aria-hidden="true")
  span.online-count {{ count ?? '—' }}
app-dialog(icon="users" v-model:show="show" title="Пользователи онлайн" :style="{ width: 'min(38.75rem, calc(100vw - 1.5rem))' }")
  .stack
    p.muted(v-if="windowSeconds") Активность за последние {{ Math.ceil(windowSeconds / 60) }} мин.
    .online-scroll(role="region" aria-label="Список пользователей онлайн" tabindex="0")
      request-state(:loading="loading" :error="error" :empty="!data.length" @retry="refresh")
        user-list(:users="data" :online="true" :show-joined="false")
</template>
<style scoped>
.online-button { flex-shrink: 0; }
.online-count { min-width: 2ch; font-variant-numeric: tabular-nums; }
.online-scroll { max-height: min(60vh, 32rem); overflow-y: auto; overscroll-behavior: contain; padding-inline: .25rem; }
</style>
