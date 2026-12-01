<script setup lang="ts">
import { computed, ref } from 'vue';
import { NButton, NAlert, NSpin } from 'naive-ui';
import { useWorldActivity } from '@/hooks/useWorldActivity';
import type { ActivityScope } from '@/services/api/worldActivity';
import { narrateActivity, opportunityLink } from '@/entities/world/activityStory';
const props = defineProps<{ nodeId: number; world?: boolean; session: number; owner: number }>();
const personal = ref(false);
const title = computed(() => personal.value ? 'Личная хроника' : props.world ? 'Хроника мира' : 'Хроника объекта');
const scope = computed<ActivityScope>(() => personal.value ? 'personal' : props.world ? 'world' : 'object');
const { items, pending, next, loading, error, connected, more, apply, reload } = useWorldActivity(scope, computed(() => props.nodeId), computed(() => props.session), computed(() => props.owner));
const date = (value: number) => new Date(value * 1000).toLocaleString('ru-RU');
</script>
<template lang="pug">
section.world-activity(:aria-label="title")
  h2 {{ title }}
  n-button(size="small" :aria-pressed="personal" @click="personal = !personal") {{ personal ? (world ? 'К хронике мира' : 'К хронике объекта') : 'Личная хроника' }}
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
      p {{ narrateActivity(item) }}
      a(v-if="item.node_id === nodeId && opportunityLink(item.type)" href="#map") {{ opportunityLink(item.type) }}
      router-link(v-else-if="item.node_id && opportunityLink(item.type)" :to="`/world/nodes/${item.node_id}#map`") {{ opportunityLink(item.type) }}
      router-link(v-else-if="item.node_id && item.node_id !== nodeId" :to="`/world/nodes/${item.node_id}`") {{ item.node_name }}
      details(v-if="item.items?.length || item.rank")
        summary Подробности
        ul(v-if="item.items?.length")
          li(v-for="resource in item.items" :key="resource.code") {{ resource.name }} × {{ resource.quantity }}
        small(v-if="item.rank") Ранг {{ item.rank }}
  n-button(v-if="next" :loading="loading" @click="more") Показать ещё
</template>
<style scoped>
.world-activity { min-width: 0; padding: 1rem; border: 1px solid var(--border); border-radius: .9rem; }
ol { list-style: none; padding: 0; margin: .75rem 0; }
ol > li { padding: .65rem 0; border-bottom: 1px solid var(--border); overflow-wrap: anywhere; }
summary { cursor: pointer; }
.event-meta { display: flex; flex-wrap: wrap; column-gap: .75rem; align-items: baseline; }
time, small { color: var(--text-muted); font-size: .8rem; }
p { margin: .25rem 0; }
</style>
