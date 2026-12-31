<script setup lang="ts">
import { useRoute } from 'vue-router';
import { publicAtlasQuery } from '@/entities/world/publicAtlasQuery';
import AppTextHint from '@/components/AppTextHint.vue';
import { computed, onMounted, onBeforeUnmount, ref, watch, watchPostEffect, type ObjectDirective } from 'vue';
import { NButton, NAlert, NSpin } from 'naive-ui';
import { useWorldActivity } from '@/hooks/useWorldActivity';
import type { ActivityScope } from '@/services/api/worldActivity';
import { narrateActivity } from '@/entities/world/activityStory';

const props = defineProps<{ nodeId?: number; world?: boolean; embeddedPersonal?: boolean; publicFeed?: boolean; unavailable?: ReadonlySet<number>; session: number; owner?: number }>();
const route = useRoute();
const personal = ref(!!props.embeddedPersonal);
const title = computed(() => personal.value ? 'Личная хроника' : props.world || props.publicFeed ? 'Хроника мира' : 'Хроника объекта');
const scope = computed<ActivityScope>(() => props.publicFeed ? 'chronicle' : personal.value ? 'personal' : props.world ? 'world' : 'object');
const { items, freshIds, next, loading, error, more, markSeen, reload } = useWorldActivity(scope, computed(() => props.nodeId ?? null), computed(() => props.session), computed(() => props.owner ?? 0));
const emit = defineEmits<{ 'public-change': []; locate: [] }>();
watch(() => items.value[0]?.cursor, (cursor, before) => {
  if (props.publicFeed && before !== undefined && cursor !== undefined && cursor > before) emit('public-change');
});
const toggleLabel = computed(() => personal.value ? (props.world ? 'К хронике мира' : 'К хронике объекта') : 'Личная хроника');
const date = (value: number) => new Date(value * 1000).toLocaleString('ru-RU');

const list = ref<HTMLOListElement | null>(null);
const listHeight = ref<string>();
watchPostEffect(onCleanup => {
  const count = items.value.length;
  const element = list.value;
  if (!props.publicFeed || !element || count <= 10) { listHeight.value = undefined; return; }
  const rows = Array.from(element.children).slice(0, 10);
  const measure = () => { listHeight.value = rows.reduce((height, row) => height + row.getBoundingClientRect().height, 0) + 'px'; };
  measure();
  if (typeof ResizeObserver !== 'undefined') {
    const sizes = new ResizeObserver(measure);
    rows.forEach(row => sizes.observe(row));
    onCleanup(() => sizes.disconnect());
  }
});

const visible = new Set<Element>();
const observed = new Map<Element, string>();
const timers = new Map<Element, ReturnType<typeof setTimeout>>();
let observer: IntersectionObserver | undefined;
function cancel(el: Element) { clearTimeout(timers.get(el)); timers.delete(el); }
function schedule(el: Element) {
  const id = observed.get(el);
  if (!id || timers.has(el) || document.visibilityState !== 'visible') return;
  timers.set(el, setTimeout(() => { timers.delete(el); markSeen(id); }, 1400));
}
function visibilityChanged() {
  for (const el of visible) {
    if (document.visibilityState === 'visible') schedule(el);
    else cancel(el);
  }
}
function stopObserving(el: Element) {
  cancel(el); visible.delete(el); observed.delete(el); observer?.unobserve(el);
}
function observe(el: Element, id: string | false) {
  if (!id) { if (observed.has(el)) stopObserving(el); return; }
  if (observed.get(el) === id) return;
  observed.set(el, id); observer?.observe(el);
}
const vNewEntry: ObjectDirective<HTMLElement, string | false> = {
  mounted: (el, binding) => observe(el, binding.value),
  updated: (el, binding) => observe(el, binding.value),
  beforeUnmount: stopObserving,
};
onMounted(() => {
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(changes => {
      for (const entry of changes) {
        if (!observed.has(entry.target)) continue;
        if (entry.isIntersecting && entry.intersectionRatio >= .5) { visible.add(entry.target); schedule(entry.target); }
        else { visible.delete(entry.target); cancel(entry.target); }
      }
    }, { threshold: .5 });
    for (const el of observed.keys()) observer.observe(el);
  }
  document.addEventListener('visibilitychange', visibilityChanged);
});
onBeforeUnmount(() => {
  observer?.disconnect();
  for (const timer of timers.values()) clearTimeout(timer);
  document.removeEventListener('visibilitychange', visibilityChanged);
});
</script>
<template lang="pug">
section.world-activity(:aria-label="title" :class="{ embedded: embeddedPersonal }")
  header(v-if="!embeddedPersonal")
    h2.section-title
      font-awesome-icon(:icon="personal ? 'user' : 'scroll'" aria-hidden="true")
      | {{ title }}
    n-button(v-if="!publicFeed" size="small" quaternary :aria-label="toggleLabel" :title="toggleLabel" :aria-pressed="personal" @click="personal = !personal")
      template(#icon)
        font-awesome-icon(:icon="personal ? 'scroll' : 'user'" aria-hidden="true")
  n-alert(v-if="error" type="warning") {{ error }}
  n-button(v-if="error" @click="reload") Повторить
  n-spin(v-if="loading && !items.length")
  p(v-else-if="!items.length && !error") Здесь пока нет событий.
  ol(ref="list" :class="{ scrollable: publicFeed }" :style="{ maxHeight: listHeight }" :tabindex="listHeight ? 0 : undefined")
    li(v-for="item in items" :key="item.id" :class="{ 'is-new': freshIds.has(item.id) }")
      app-text-hint(:label="date(item.server_time)" v-slot="{ events }")
        time.event-time(v-new-entry="freshIds.has(item.id) && item.id" tabindex="0" :datetime="new Date(item.server_time * 1000).toISOString()" :aria-label="date(item.server_time)" v-on="events")
          font-awesome-icon(icon="clock" aria-hidden="true")
      span.event-story
        | {{ narrateActivity(item) }}
        router-link.event-map(v-if="publicFeed && item.map_node_id && !unavailable?.has(item.map_node_id)" :to="{ path: '/', query: publicAtlasQuery(item.map_node_id, route.query), hash: '#atlas' }" :aria-label="'На карте · ' + item.node_name") На карте
        router-link.event-map(v-else-if="personal && item.map_node_id && item.type.startsWith('world.item.')" :to="{ path: '/world/atlas/' + item.map_node_id, query: publicAtlasQuery(null, route.query) }" :aria-label="'На карте · ' + item.node_name" @click="emit('locate')") На карте
  n-button(v-if="next" :loading="loading" @click="more") Показать ещё
</template>
<style scoped>
.world-activity { min-width: 0; padding: 0 var(--panel-inset) .25rem; border: 1px solid var(--border); border-radius: var(--panel-radius); background: var(--bg-surface); }
header { display: flex; align-items: center; justify-content: space-between; gap: .5rem; padding: .5rem var(--panel-inset); margin-inline: calc(-1 * var(--panel-inset)); border-bottom: 1px solid var(--border); }
.world-activity.embedded { border: 0; }
.embedded ol { max-height: clamp(8rem, 100svh - 17rem, 26rem); overflow-y: auto; }
.embedded .event-map { display: inline-flex; min-height: 2.5rem; align-items: center; }
ol.scrollable { overflow-y: auto; }
ol { list-style: none; padding: 0; margin: 0; }
ol > li { display: grid; grid-template-columns: 1.125rem minmax(0, 1fr); align-items: baseline; gap: .75rem; padding-block: var(--row-inset); transition: background-color .7s ease-out; }
ol > li + li { border-top: 1px solid var(--border); }
ol > li.is-new { background-color: var(--primary-soft); }
.is-new .event-time { color: var(--primary); }
.event-story { min-width: 0; white-space: normal; overflow-wrap: anywhere; font-size: .875rem; line-height: 1.5; }
.event-time { text-align: center; color: var(--text-muted); cursor: help; font-size: .8125rem; }
.world-activity > :is(.n-button, .n-alert, .n-spin) { margin-block: .5rem; }
@media (prefers-reduced-motion: reduce) { ol > li { transition: none; } }
p { margin: .75rem 0; }
.event-map { margin-inline-start: .5em; white-space: nowrap; }
</style>
