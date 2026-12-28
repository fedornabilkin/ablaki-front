<script setup lang="ts">
import { ref, watch } from 'vue';
import { activityHistory, type Activity } from '@/services/api/worldActivity';
import { narrateActivity } from '@/entities/world/activityStory';
const props = defineProps<{ nodeId: number; world: boolean; session: number }>();
const entries = ref<Activity[]>([]);
const expanded = ref(false), failed = ref(false), pending = ref(true), retry = ref(0);
const format = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const icon = (type: string) => /build|construction|repair/.test(type) ? 'hammer' : /money|budget|credit|sale/.test(type) ? 'coins'
  : /travel|character|arrival/.test(type) ? 'person-walking' : /garden|harvest/.test(type) ? 'seedling' : 'scroll';
watch(() => [props.nodeId, props.session, retry.value], (_, __, cleanup) => {
  const request = new AbortController();
  entries.value = []; expanded.value = failed.value = false; pending.value = true;
  // Wait for the camera to settle, and forget the previous object's private history immediately.
  const timer = setTimeout(async () => {
    try {
      const result = await activityHistory(props.world ? 'world' : 'object', props.world ? null : props.nodeId, request.signal);
      if (!request.signal.aborted) entries.value = result.items;
    } catch { if (!request.signal.aborted) failed.value = true; }
    finally { if (!request.signal.aborted) pending.value = false; }
  }, 250);
  cleanup(() => { clearTimeout(timer); request.abort(); });
}, { immediate: true });
</script>
<template lang="pug">
section.chronicle(aria-label="Хроника" :class="{ expanded }")
  header
    h2 Хроника
    button(v-if="entries.length" :aria-expanded="expanded" @click="expanded = !expanded")
      | {{ expanded ? 'Свернуть' : 'Все' }}
      font-awesome-icon(icon="chevron-right" aria-hidden="true")
    button(v-else-if="!pending" aria-label="Обновить хронику" @click="retry++")
      font-awesome-icon(icon="rotate" aria-hidden="true")
  p(v-if="pending" role="status") Загружаем события…
  p(v-else-if="failed") Хроника временно недоступна.
  p(v-else-if="!entries.length") Здесь пока нет событий.
  ol(v-else)
    li(v-for="event in entries.slice(0, expanded ? entries.length : 3)" :key="event.id")
      font-awesome-icon(:icon="icon(event.type)" aria-hidden="true")
      span(:title="narrateActivity(event)") {{ narrateActivity(event) }}
      time(:datetime="new Date(event.server_time * 1000).toISOString()" :title="new Date(event.server_time * 1000).toLocaleString('ru-RU')") {{ format.format(event.server_time * 1000) }}
</template>
<style scoped>
.chronicle { min-width: 0; }
header,li,button { display: flex; align-items: center; gap: .6rem; }
header { justify-content: space-between; padding: .5rem 1rem; border-bottom: 1px solid var(--border); }
h2 { font-size: 1.28rem; margin: 0; }
p, time { color: var(--text-muted); }
p { padding: 1rem; margin: 0; }
button { min-height: 2.5rem; min-width: 2.5rem; justify-content: center; color: var(--text); font-weight: 600; background: none; border: 0; cursor: pointer; }
button:hover,li svg { color: var(--primary); }
ol { margin: 0; padding: 0 1rem; list-style: none; max-height: 26rem; overflow: auto; }
li { display: grid; grid-template-columns: 1.45rem minmax(0,1fr) auto; padding: 1rem 0; font-size: .94rem; line-height: 1.37; font-weight: 550; }
li + li { border-top: 1px solid var(--border); }
li svg { font-size: 1.15rem; }
time { font-size: .85rem; font-variant-numeric: tabular-nums; }
.chronicle:not(.expanded) li span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
