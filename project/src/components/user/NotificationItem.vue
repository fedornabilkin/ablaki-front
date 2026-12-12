<script setup lang="ts">
import { useRouter } from 'vue-router';
import { NButton } from 'naive-ui';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { faCheck } from '@fortawesome/free-solid-svg-icons';
import { notificationCategory } from '@/entities/user/notificationCategory';
import type { Notification } from '@/services/api/notificationCenter';
import { useNotificationInbox } from '@/store/notificationInbox';
const props = defineProps<{ item: Notification }>();
const emit = defineEmits<{ navigate: [] }>();
const inbox = useNotificationInbox(), router = useRouter();
async function navigate(event: MouseEvent) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const target = await inbox.mark(props.item);
  if (target) { emit('navigate'); await router.push(target); }
}
</script>
<script lang="ts">
const timestamp = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
</script>
<template lang="pug">
article.notification-item
  .notification-copy
    .title-line
      span.unread-dot(v-if="item.read_at === null" role="img" aria-label="Непрочитано")
      a.notification-title(v-if="item.target" :href="router.resolve(item.target).href" @click="navigate") {{ item.title }}
      strong.notification-title(v-else) {{ item.title }}
    p(v-if="item.body && item.body !== item.title") {{ item.body }}
    time(:datetime="new Date(item.created_at * 1000).toISOString()") {{ timestamp.format(item.created_at * 1000) }}
  .notification-tools
    span.notification-type(role="img" :aria-label="notificationCategory(item.type).label" :title="notificationCategory(item.type).label")
      font-awesome-icon(:icon="notificationCategory(item.type).icon" aria-hidden="true")
    n-button(v-if="item.read_at === null" quaternary circle size="tiny" title="Отметить прочитанным" :aria-label="`Отметить прочитанным: ${item.title}`" :disabled="inbox.writing" @click="inbox.mark(item)")
      font-awesome-icon(:icon="faCheck" aria-hidden="true")
</template>
<style scoped>
.notification-item { display: grid; grid-template-columns: minmax(0, 1fr) 1.75rem; gap: .375rem; padding: .375rem .5rem; border-top: 1px solid var(--border); overflow-wrap: anywhere; }
.title-line { display: flex; align-items: baseline; gap: .375rem; }
.unread-dot { flex: 0 0 .45rem; height: .45rem; align-self: flex-start; margin-top: .35rem; border-radius: 50%; background: var(--primary); }
.notification-copy, .notification-title { min-width: 0; white-space: normal; overflow-wrap: anywhere; }
.notification-title { font-size: .875rem; font-weight: 600; line-height: 1.3; }
a.notification-title { color: var(--primary); }
.notification-copy p { margin: .125rem 0 0; font-size: .8125rem; line-height: 1.35; }
.notification-copy time { display: block; margin-top: .125rem; color: var(--text-muted); font-size: .75rem; line-height: 1.25; }
.notification-tools { display: flex; flex-direction: column; align-items: center; justify-content: space-between; }
.notification-type { display: inline-flex; align-items: center; height: 1.125rem; font-size: .8125rem; color: var(--text-muted); }
.notification-tools button { min-width: 1.75rem; min-height: 1.75rem; }
</style>
