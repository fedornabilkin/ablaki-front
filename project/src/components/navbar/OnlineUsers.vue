<script setup lang="ts">
import AppDialog from '@/components/AppDialog.vue';
import { onScopeDispose, ref, watch } from 'vue';
import { useStore } from 'vuex';
import { NButton } from 'naive-ui';
import UserList from '@/components/user/UserList.vue';
import RequestState from '@/components/RequestState.vue';
import { usePageRequest } from '@/hooks/usePageRequest';
import { onlineUsers, type RecordData } from '@/services/api/portal';
import { parseOnlineCount } from '@/services/api/header';
import { subscribeSocket } from '@/services/worldSocket';
const store = useStore();
const count = ref<number | null>(null);
const revision = ref<number | null>(null);
const show = ref(false);
const { data, loading, error, refresh } = usePageRequest(
  () => show.value && revision.value !== null ? onlineUsers() : Promise.resolve([]),
  [] as RecordData[], [show, revision]
);
function disconnected() {
  count.value = null;
  revision.value = null;
}
let unsubscribe = () => {};
watch([() => store.getters['auth/token'], () => store.getters['auth/user']?.id, () => store.state.auth.revision], () => {
  unsubscribe();
  disconnected();
  unsubscribe = subscribeSocket('online', () => ({}), raw => {
    count.value = parseOnlineCount(raw).count;
    revision.value = (revision.value ?? 0) + 1;
  }, disconnected);
}, { immediate: true });
onScopeDispose(() => unsubscribe());
</script>
<template lang="pug">
n-button.online-button(quaternary @click="show = true" title="Пользователи онлайн" :aria-label="count === null ? 'Посмотреть пользователей онлайн' : 'Онлайн: ' + count + '. Посмотреть пользователей'")
  template(#icon)
    font-awesome-icon(icon="users" aria-hidden="true")
  span.online-count {{ count ?? '—' }}
app-dialog(icon="users" v-model:show="show" title="Пользователи онлайн" :style="{ width: 'min(38.75rem, calc(100vw - 1.5rem))' }")
  .stack
    .online-scroll(role="region" aria-label="Список пользователей онлайн" tabindex="0")
      p.muted(v-if="count === null") Ожидание соединения…
      request-state(v-else :loading="loading" :error="error" :empty="!data.length" @retry="refresh")
        user-list(:users="data" :online="true" :show-joined="false")
</template>
<style scoped>
.online-button { flex-shrink: 0; }
.online-count { min-width: 2ch; font-variant-numeric: tabular-nums; }
.online-scroll { max-height: min(60vh, 32rem); overflow-y: auto; overscroll-behavior: contain; padding-inline: .25rem; }
</style>
