<script setup lang="ts">
import { computed } from 'vue';
import { NButton, NAlert, NSpin } from 'naive-ui';
import { useWorldActivity } from '@/hooks/useWorldActivity';
import { activityText, type ActivityScope } from '@/services/api/worldActivity';
const props = defineProps<{ nodeId: number; world?: boolean; session: number; owner: number }>();
const scope = computed<ActivityScope>(() => props.world ? 'world' : 'object');
const { items, pending, next, loading, error, connected, more, apply, reload } = useWorldActivity(scope, computed(() => props.nodeId), computed(() => props.session), computed(() => props.owner));
const date = (value: number) => new Date(value * 1000).toLocaleString('ru-RU');
</script>
<template lang="pug">
section.world-activity(aria-label="События")
  h2 {{ world ? 'События мира' : 'События объекта' }}
  small {{ connected ? 'Обновляется в реальном времени' : 'Автоматическое обновление' }}
  n-alert(v-if="error" type="warning") {{ error }}
  n-button(v-if="error" @click="reload") Повторить
  n-button(v-if="pending.length" @click="apply") Новые события: {{ pending.length }}
  n-spin(v-if="loading && !items.length")
  p(v-else-if="!items.length && !error") Здесь пока нет событий.
  ol
    li(v-for="item in items" :key="item.id")
      .event-meta
        time(:datetime="new Date(item.server_time * 1000).toISOString()") {{ date(item.server_time) }}
        small(v-if="item.rank") Ранг {{ item.rank }}
      p {{ activityText(item) }}
      router-link(v-if="item.node_id && item.node_id !== nodeId" :to="`/world/nodes/${item.node_id}`") {{ item.node_name }}
  n-button(v-if="next" :loading="loading" @click="more") Показать ещё
</template>
<style scoped>
.world-activity { min-width: 0; padding: 1rem; border: 1px solid var(--border); border-radius: .9rem; }
ol { list-style: none; padding: 0; margin: .75rem 0; }
li { padding: .65rem 0; border-bottom: 1px solid var(--border); overflow-wrap: anywhere; }
.event-meta { display: flex; flex-wrap: wrap; column-gap: .75rem; align-items: baseline; }
time, small { color: var(--text-muted); font-size: .8rem; }
p { margin: .25rem 0; }
</style>
