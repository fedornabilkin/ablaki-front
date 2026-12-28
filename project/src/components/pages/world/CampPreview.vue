<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref } from 'vue';
import type { MapPoint } from '@/entities/world/coordinates';
import { buildMapScene, plotAt, plotCenter, plotState, rowHeight, spacing } from '@/entities/world/mapScene';
import { levels, previewCells, previewPlaces, zoomTarget, type Layout, type PreviewLevel } from '@/entities/world/campPreview';
import PanMap from './PanMap.vue';
import WorldMapScene from './WorldMapScene.vue';

const options: Layout[] = ['yard', 'edge'];
const layout = ref<Layout>('yard'), level = ref<PreviewLevel>('camp');
const places = computed(() => previewPlaces(level.value, layout.value));
const scene = computed(() => {
  // Reserve space outside the playable area for panning at overview scale.
  const result = buildMapScene(places.value.map(p => p.node), previewCells(level.value), { x: -6, y: -6, width: 13, height: 13 });
  result.grid.bounds = { x: -2, y: -2, width: 5, height: 5 };
  return result;
});
const parent = computed(() => levels[level.value].parent);
const pan = ref<InstanceType<typeof PanMap>>();
const cell = ref<MapPoint>({ x: 0, y: 0 });
const choice = computed(() => places.value.find(p => p.node.coordinates.x === cell.value.x && p.node.coordinates.y === cell.value.y));
const labels = { open: 'Свободный участок', discovered: 'Исследованный участок', closed: 'Новый участок' };
const status = computed(() => plotState(scene.value.grid, cell.value) ?? 'closed');
const target = computed(() => plotCenter(scene.value.grid, cell.value));
const trail = computed(() => {
  const result: PreviewLevel[] = [];
  let key: PreviewLevel | undefined = level.value;
  while (key) { result.unshift(key); key = levels[key].parent; }
  return result;
});
let pending: ReturnType<typeof setTimeout> | undefined;
function cancel() { clearTimeout(pending); }
onScopeDispose(cancel);
function pick(p: MapPoint) { cancel(); cell.value = p; }
function select(id: number, locate = false) {
  const place = places.value.find(p => p.id === id);
  if (!place) return;
  pick(place.node.coordinates);
  if (locate) pan.value?.locate(target.value);
}
function visit(next: PreviewLevel, pivot?: MapPoint) {
  cancel();
  const previous = level.value;
  level.value = next;
  cell.value = (places.value.find(p => p.next === previous) ?? places.value[0]).node.coordinates;
  void nextTick(() => pan.value?.frameAt(target.value, pivot));
}
function changeLayout(value: Layout) {
  const id = choice.value?.id ?? 1;
  layout.value = value;
  select(id);
  pan.value?.center(plotCenter(scene.value.grid, { x: 0, y: 0 }));
}
function magnify(zoom: number, pivot: MapPoint, point: MapPoint, direction: number) {
  cancel();
  const next = zoomTarget(level.value, layout.value, zoom, direction, plotAt(scene.value.grid, point));
  if (next) pending = setTimeout(() => visit(next, pivot), 170);
}
</script>

<template lang="pug">
main.container.camp
  header
    .context
      span.kicker Макет · без сохранения
      h1 {{ levels[level].kind }} «{{ levels[level].title }}»
    .layouts(v-if="level === 'camp'" role="group" aria-label="Вариант застройки")
      button(v-for="option in options" :key="option" :aria-pressed="layout === option" @click="changeLayout(option)") {{ option === 'yard' ? 'Центр' : 'Периметр' }}
    button(v-else @click="visit('camp')") К стоянке
  nav.trail(aria-label="Уровни карты")
    template(v-for="(key, index) in trail" :key="key")
      span(v-if="index" aria-hidden="true") ›
      button(v-if="key !== level" @click="visit(key)") {{ levels[key].title }}
      strong(v-else aria-current="page") {{ levels[key].title }}
  .layout
    section.canvas(aria-label="Карта")
      pan-map(ref="pan" :label="levels[level].title" :area="scene.area" :focus="target" :min-span="10.6 * spacing" :fit-height="10.6 * rowHeight" single @magnify="magnify")
        template(#default="{ view, scale }")
          world-map-scene(overview :markers="scene.markers" :grid="scene.grid" :selection="[cell]" :selected="choice?.id" :view="view" :scale="scale" @choose="select($event)" @plot="pick")
        template(#navigation)
          button.center(aria-label="Показать выбор на карте" @click="pan?.center()")
            font-awesome-icon(icon="crosshairs")
            | К выбору
      .legend(v-if="level === 'camp'")
        span Открыт
        span Исследован
        span Новый
    aside
      section.card(aria-live="polite")
        .meta
          span.kicker {{ choice ? 'Выбрано на карте' : 'Участок' }}
          span {{ cell.x }}, {{ cell.y }}
        h2
          font-awesome-icon(:icon="choice?.icon ?? 'map'")
          | {{ choice?.name ?? labels[status] }}
        p(v-if="choice") {{ choice.description }}
        p(v-else) {{ status === 'open' ? 'Здесь нет постройки.' : status === 'discovered' ? 'Участок ещё не приобретён.' : 'Участок пока не исследован.' }}
        template(v-if="choice?.id === 1 || level === 'shop'")
          progress(value="60" max="100" aria-label="Готовность мастерской")
          .meta
            strong 60%
            span Осталось 36 мин работы
        button.primary(v-if="choice?.next" @click="visit(choice.next)") {{ level === 'camp' ? 'Осмотреть стройку' : 'Приблизить' }} →
        button(v-else-if="parent" @click="visit(parent)") ← {{ levels[parent].title }}
      section.objects(v-if="level === 'camp'")
        h3 На стоянке
        button(v-for="place in places" :key="place.id" :aria-pressed="choice?.id === place.id" @click="select(place.id, true)")
          font-awesome-icon(:icon="place.icon")
          | {{ place.name }}
          span {{ place.node.coordinates.x }}, {{ place.node.coordinates.y }}
      p.help Перетащите карту мышью или пальцем. Приближайте колесом или двумя пальцами над объектом. При 65% и ниже откроется родитель, от 180% — доступные детали.
</template>

<style scoped>
.camp { max-width: 1320px; padding-block: 1.4rem 5rem; --plot-open: #b8834f; --plot-discovered: #5ebdb0; --plot-closed: #686a72; }
header, .layouts, .trail, .meta, .legend, button, h2 { display: flex; align-items: center; gap: .6rem; }
header, .meta { justify-content: space-between; }
header, .trail { flex-wrap: wrap; }
h1, h2, h3, p { margin: 0; }
h1 { font-size: clamp(1.35rem, 3vw, 2rem); }
h2 { font-size: 1.35rem; }
h3 { font-size: 1rem; margin-bottom: .65rem; }
.kicker { color: var(--primary); font-weight: 700; font-size: .73rem; letter-spacing: .08em; text-transform: uppercase; }
button { min-height: 44px; cursor: pointer; border: 1px solid var(--border); background: var(--bg-surface-2); color: var(--text); font-weight: 600; padding: 0 .85rem; border-radius: .6rem; justify-content: center; }
button:hover, button[aria-pressed=true] { border-color: var(--primary); color: var(--primary); }
button:focus-visible { outline: 2px solid var(--primary); }
.layouts { gap: .25rem; }
.trail { margin-block: .4rem .8rem; font-size: .84rem; color: var(--text-muted); }
.trail button { background: none; padding: 0; border: none; color: inherit; min-height: 34px; }
.trail button:hover, .trail strong { color: var(--text); }
.layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(19rem, 31%); gap: 1rem; align-items: start; }
.canvas, .card, .objects { border: 1px solid var(--border); border-radius: 1rem; background: var(--bg-surface); overflow: hidden; }
.canvas :deep(.pan-map) { height: clamp(22rem, 56vh, 37rem); max-height: none; aspect-ratio: auto; background: radial-gradient(ellipse at center,#25231d,#141415 75%); }
.canvas :deep(.map-tools) { padding: .6rem; justify-content: space-between; }
.canvas :deep(.label) { stroke: #131313; stroke-width: 3px; paint-order: stroke; }
.legend { justify-content: center; padding: .75rem .4rem; border-top: 1px solid var(--border); gap: 1rem; font-size: .8rem; }
.legend span::before { content: ''; display: inline-block; height: .6rem; width: .6rem; transform: scaleY(.75) rotate(45deg); margin-right: .4rem; border: 2px solid var(--plot-open); }
.legend span:nth-child(2)::before { border-color: var(--plot-discovered); }
.legend span:last-child::before { border-color: var(--plot-closed); }
aside, .card { display: grid; gap: .9rem; }
.card, .objects { padding: 1.2rem; }
.meta, p, .objects button span { color: var(--text-muted); }
.meta { font-size: .86rem; }
progress { accent-color: var(--primary); width: 100%; height: .65rem; }
.primary { background: var(--primary); color: var(--text-on-acc,#19110a); border-color: transparent; }
.primary:hover { color: #141414; background: var(--primary-hover); }
.objects button { width: 100%; justify-content: start; background: none; border-color: transparent; }
.objects button[aria-pressed=true] { background: var(--primary-soft); }
.objects button span { margin-left: auto; font-size: .82rem; }
.help { line-height: 1.5; font-size: .86rem; }
@media(max-width: 53rem) {
  .camp { padding-top: .75rem; }
  .layout { grid-template-columns: minmax(0,1fr); gap: .7rem; }
  .card { gap: .45rem; padding: .8rem; }
  .canvas :deep(.pan-map) { height: clamp(13rem, min(64vw, 32svh), 23rem); }
  .legend, .trail { font-size: .75rem; gap: .45rem; }
  .legend { padding-block: .45rem; }
  .canvas :deep(.map-tools) { padding: .4rem; }
  .canvas :deep(.zoom button.percent) { width: 3rem; }
  .trail { margin: .15rem 0 .35rem; gap: .25rem .4rem; }
  .trail button { min-height: 30px; }
  .trail :nth-last-child(n+8) { display: none; }
  .layouts button, .center { padding-inline: .55rem; font-size: .8rem; }
}
@media(max-width: 22rem) {
  .trail :nth-last-child(n+6) { display: none; }
  .canvas :deep(.label) { font-size: 11px; }
}
</style>
