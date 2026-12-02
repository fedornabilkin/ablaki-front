<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watchPostEffect, type ObjectDirective } from 'vue';
import { NButton, NAlert, NSpin } from 'naive-ui';
import { useWorldActivity } from '@/hooks/useWorldActivity';
import type { ActivityScope } from '@/services/api/worldActivity';
import { narrateActivity } from '@/entities/world/activityStory';

const props = defineProps<{ nodeId?: number; world?: boolean; publicFeed?: boolean; session: number; owner?: number }>();
const personal = ref(false);
const title = computed(() => personal.value ? 'Личная хроника' : props.world || props.publicFeed ? 'Хроника мира' : 'Хроника объекта');
const scope = computed<ActivityScope>(() => props.publicFeed ? 'chronicle' : personal.value ? 'personal' : props.world ? 'world' : 'object');
const { items, freshIds, next, loading, error, more, markSeen, reload } = useWorldActivity(scope, computed(() => props.nodeId ?? null), computed(() => props.session), computed(() => props.owner ?? 0));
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
section.world-activity(:aria-label="title")
  header
    h2 {{ title }}
    n-button(v-if="!publicFeed" size="small" circle quaternary :aria-label="toggleLabel" :title="toggleLabel" :aria-pressed="personal" @click="personal = !personal")
      template(#icon)
        font-awesome-icon(:icon="personal ? 'scroll' : 'user'" aria-hidden="true")
  n-alert(v-if="error" type="warning") {{ error }}
  n-button(v-if="error" @click="reload") Повторить
  n-spin(v-if="loading && !items.length")
  p(v-else-if="!items.length && !error") Здесь пока нет событий.
  ol(ref="list" :class="{ scrollable: publicFeed }" :style="{ maxHeight: listHeight }" :tabindex="listHeight ? 0 : undefined")
    li(v-for="item in items" :key="item.id" :class="{ 'is-new': freshIds.has(item.id) }")
      time.event-time(v-new-entry="freshIds.has(item.id) && item.id" tabindex="0" :datetime="new Date(item.server_time * 1000).toISOString()" :aria-label="date(item.server_time)")
        font-awesome-icon(icon="clock" aria-hidden="true")
        span.date-tip(aria-hidden="true") {{ date(item.server_time) }}
      span.event-story {{ narrateActivity(item) }}
  n-button(v-if="next" :loading="loading" @click="more") Показать ещё
</template>
<style scoped>
.world-activity { box-sizing: border-box; width: 100%; min-width: 0; padding: .8rem 1rem; border: 1px solid var(--border); border-radius: .9rem; }
@media (min-width: 48rem) { .world-activity { width: 50%; } }
header, ol > li { display: flex; gap: .65rem; }
header { align-items: center; justify-content: space-between; }
h2 { margin: 0; font-size: 1.2rem; }
ol.scrollable { overflow-y: auto; scrollbar-gutter: stable; }
.scrollable > li:first-child .date-tip { top: 100%; bottom: auto; }
ol { list-style: none; padding: 0; margin: .75rem 0; }
ol > li { align-items: baseline; padding: .5rem .4rem; border-inline-start: 3px solid transparent; border-bottom: 1px solid var(--border); transition: background-color .7s ease-out, border-inline-start-color .7s ease-out; }
ol > li.is-new { background-color: var(--primary-soft); border-inline-start-color: var(--primary); }
.event-story { min-width: 0; white-space: normal; overflow-wrap: anywhere; font: 1.05rem/1.55 Georgia, serif; }
.event-time { position: relative; flex: none; color: var(--text-muted); cursor: help; font-size: .8rem; }
.date-tip { display: none; position: absolute; z-index: 1; bottom: 100%; left: 0; white-space: nowrap; background: var(--bg-surface); color: var(--text); padding: .25rem .5rem; border: 1px solid var(--border); border-radius: .35rem; }
.event-time:hover .date-tip, .event-time:focus .date-tip { display: block; }
@media (prefers-reduced-motion: reduce) { ol > li { transition: none; } }
p { margin: .25rem 0; }
</style>
