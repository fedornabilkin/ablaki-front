<script setup lang="ts">
import { defineAsyncComponent, nextTick, ref, watch } from 'vue';
import { subscribeSocket } from '@/services/worldSocket';
import { activityHistory, parseActivityPage, type Activity } from '@/services/api/worldActivity';
import { narrateActivity } from '@/entities/world/activityStory';
import { accessible } from '@/entities/world/mapZoom';
import type { WorldNode } from '@/entities/world/types';
const props = defineProps<{ nodeId: number; world: boolean; session: number; place?: WorldNode; children?: WorldNode[]; observeNode?: number; owner?: number }>();
const WorldActivityPanel = defineAsyncComponent(() => import('./WorldActivityPanel.vue'));
const personal = ref(false);
watch(() => [props.owner, props.nodeId, props.session], () => { personal.value = false; });
// History comes from the server-filtered feed. A socket update can race a
// navigation or permission change. Only use labels already on the current map.
function liveEntry(event: Activity) {
  const place = props.place;
  if (!place || place.id !== props.nodeId || !accessible(place) || event.world_id !== place.root_id) return;
  const object = event.node_id === place.id ? place : props.children?.find(n =>
    n.id === event.node_id && n.parent_id === place.id && n.root_id === place.root_id);
  if (!object || !accessible(object)) return;
  return { ...event, node_name: object.label };
}
const emit = defineEmits<{
  returnToMap: [];
  reconcile: [node: number, changes: Activity[], recovered: boolean];
  observed: [node: number, changes: Activity[], recovered: boolean];
  revoked: [node: number];
}>();
const panel = ref<HTMLElement>();
const entries = ref<Activity[]>([]);
const next = ref<string | null>(null);
let request: AbortController;
let unsubscribe = () => {};
let settle: ReturnType<typeof setTimeout> | undefined;
function stop() {
  clearTimeout(settle);
  unsubscribe();
  unsubscribe = () => {};
}
// The activity cursor is for replay, independent of the older-page cursor.
// Facts only invalidate the map. They are never a source of rights or building state.
function listen(after: number, signal: AbortSignal) {
  const node = props.nodeId;
  let disconnected = false;
  // A city's feed omits individual market trades. While a child panel is
  // open, follow just that object from the same authorised activity cursor.
  const stopChild = watch(() => props.observeNode, (child, _, cleanup) => {
    if (!child || child === node) return;
    let cursor = after, interrupted = false;
    cleanup(subscribeSocket('object', () => ({ node: child, after: cursor }), raw => {
      if (signal.aborted || child !== props.observeNode) return;
      const page = parseActivityPage(raw);
      const events = page.items.filter(item => item.cursor > cursor && item.node_id === child);
      cursor = page.reset ? page.cursor : Math.max(cursor, page.cursor);
      if (interrupted || page.reset || events.length) emit('observed', child, events, interrupted || page.reset);
      interrupted = false;
    }, revoked => {
      if (signal.aborted || child !== props.observeNode) return;
      interrupted = true;
      if (revoked) emit('observed', child, [], true);
    }));
  }, { immediate: true });
  const stopMain = subscribeSocket(props.world ? 'world' : 'object', () => ({ node, after }), raw => {
    if (signal.aborted || node !== props.nodeId) return;
    const page = parseActivityPage(raw);
    const changes = page.items.filter(event => event.cursor > after);
    // A newly placed child is not in the local index yet. Re-read the same tile
    // through the existing guarded queue, even when there is no public story.
    const changed = page.mapChange?.map === node && page.mapChange.revision > after;
    const reconcile = disconnected || page.reset || changed;
    disconnected = false;
    after = Math.max(after, page.cursor);
    if (changes.length && !page.reset) {
      const current = new Map(entries.value.map(event => [event.id, event]));
      for (const event of changes) {
        const visible = liveEntry(event);
        if (visible && !current.has(event.id)) current.set(event.id, visible);
      }
      entries.value = [...current.values()].sort((a, b) => b.cursor - a.cursor);
      if (!expanded.value && entries.value.length > 100) { retry.value++; return; }
    }
    if (props.observeNode === node && (reconcile || changes.length)) emit('observed', node, changes, reconcile);
    if (reconcile || changes.length) emit('reconcile', node, changes, reconcile);
    if (page.reset) retry.value++;
  }, revoked => {
    if (signal.aborted || node !== props.nodeId) return;
    if (!revoked) { disconnected = true; return; }
    request.abort();
    stop();
    clear();
    failed.value = true;
    pending.value = false;
    emit('revoked', node);
  });
  unsubscribe = () => { stopChild(); stopMain(); };
}
const expanded = ref(false), failed = ref(false), pending = ref(true), retry = ref(0);
const format = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const icon = (type: string) => /build|construction|repair/.test(type) ? 'hammer' : /money|budget|credit|sale/.test(type) ? 'coins'
  : /travel|character|arrival/.test(type) ? 'person-walking' : /garden|harvest/.test(type) ? 'seedling' : 'scroll';
function clear() {
  entries.value = [];
  next.value = null;
  expanded.value = false;
}
async function load(cursor?: string) {
  const { signal } = request;
  pending.value = true;
  failed.value = false;
  try {
    const page = await activityHistory(props.world ? 'world' : 'object', props.nodeId, signal, cursor);
    if (signal.aborted) return;
    // Match the node's chronicle, including the server-selected event from a child.
    const events = new Map(entries.value.map(event => [event.id, event]));
    if (page.spotlight) events.set(page.spotlight.id, page.spotlight);
    for (const event of page.items) events.set(event.id, event);
    entries.value = [...events.values()].sort((a, b) => b.cursor - a.cursor);
    next.value = page.next_cursor;
    // Brief stops during a drag should not churn subscriptions on the shared socket.
    // Replay from the original HTTP cursor covers this extra settling time.
    if (!cursor) settle = setTimeout(() => listen(page.cursor, signal), 500);
  } catch (error) {
    if (signal.aborted) return;
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (status === 401 || status === 403 || status === 404) { clear(); stop(); }
    failed.value = true;
  } finally {
    if (!signal.aborted) pending.value = false;
  }
}
function toggle() {
  expanded.value = !expanded.value;
  // On phones the heading can be just above the bottom navigation when tapped.
  if (expanded.value && typeof window !== 'undefined' && window.matchMedia?.('(max-width: 54rem)').matches) {
    void nextTick(() => panel.value?.scrollIntoView({ block: 'center' }));
  }
}
function more() {
  if (expanded.value && next.value && !pending.value) void load(next.value);
}
function back() {
  personal.value = false;
  expanded.value = false;
  emit('returnToMap');
}
watch(() => [props.nodeId, props.world, props.session, retry.value], (_, __, cleanup) => {
  request = new AbortController();
  clear();
  failed.value = false;
  pending.value = true;
  // Wait for the camera to settle, and forget the previous object's private history immediately.
  const timer = setTimeout(() => void load(), 250);
  cleanup(() => { clearTimeout(timer); request.abort(); stop(); });
}, { immediate: true });
</script>
<template lang="pug">
section.chronicle(ref="panel" aria-label="Хроника" :class="{ expanded }")
  header
    h2 {{ personal ? 'Личная хроника' : 'Хроника' }}
    button.personal(v-if="owner" type="button" :aria-pressed="personal" :aria-label="personal ? 'К хронике карты' : 'Личная хроника'" :title="personal ? 'К хронике карты' : 'Личная хроника'" @click="personal = !personal")
      font-awesome-icon(:icon="personal ? 'scroll' : 'user'" aria-hidden="true")
    button(v-if="!personal && entries.length" type="button" :aria-label="expanded ? 'Свернуть хронику' : 'Все события'" :aria-expanded="expanded" @click="toggle")
      span(v-if="expanded") Свернуть
      span(v-else) Все
        span.mobile  события
      font-awesome-icon(icon="chevron-right" aria-hidden="true")
    button(v-else-if="!personal && !pending" type="button" aria-label="Обновить хронику" @click="retry++")
      font-awesome-icon(icon="rotate" aria-hidden="true")
  world-activity-panel(v-if="personal && owner" embedded-personal :session="session" :owner="owner" @locate="back")
  p(v-else-if="pending && !entries.length" role="status") Загружаем события…
  p(v-else-if="failed && !entries.length" role="status") Хроника временно недоступна.
  p(v-else-if="!entries.length") Здесь пока нет событий.
  ol(v-else)
    li(v-for="event in entries.slice(0, expanded ? entries.length : 3)" :key="event.id")
      font-awesome-icon(:icon="icon(event.type)" aria-hidden="true")
      span(:title="narrateActivity(event)") {{ narrateActivity(event) }}
      time(:datetime="new Date(event.server_time * 1000).toISOString()" :title="new Date(event.server_time * 1000).toLocaleString('ru-RU')") {{ format.format(event.server_time * 1000) }}
  template(v-if="expanded && !personal")
    p(v-if="failed" role="status") Не удалось загрузить более ранние события.
    button.more(v-if="next" type="button" :disabled="pending" @click="more") {{ pending ? 'Загружаем…' : failed ? 'Повторить' : 'Показать ещё' }}
  button.mobile.back(v-if="expanded || personal" type="button" @click="back") Вернуться к карте
</template>
<style scoped>
.chronicle { min-width: 0; }
header,li,button { display: flex; align-items: center; gap: .6rem; }
header { justify-content: space-between; padding: .5rem 1rem; border-bottom: 1px solid var(--border); }
button.personal { margin-left: auto; }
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
li span { overflow-wrap: anywhere; }
.more, .back { width: 100%; min-height: 2.75rem; color: var(--primary); border-top: 1px solid var(--border); }
.mobile { display: none; }
@media (max-width: 54rem) {
  span.mobile { display: inline; }
  button.back { display: flex; }
  header { padding: .25rem .75rem; }
  header button { min-height: 2.75rem; color: var(--primary); }
  .expanded ol { max-height: clamp(8rem, 100svh - 17rem, 26rem); }
  .expanded header button:not(.personal) svg { transform: rotate(90deg); }
  li { padding: .75rem 0; }
}
</style>
