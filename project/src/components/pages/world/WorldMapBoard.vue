<script lang="ts">
export interface BoardProps {
  node: WorldNode;
  map: WorldMapData;
  bounds: MapBounds;
  occupied: (point: MapPoint) => boolean;
  equipment: (point: MapPoint) => PlacedWorldItem | undefined;
  selection: MapPoint[];
  selectedNode?: WorldNode;
  presence?: Record<number, number>;
  locationId?: number | null;
  choose: (point: MapPoint, event?: Modifiers) => void;
  selectMarker: (node: WorldNode, event?: Modifiers) => void;
  selectArea: (from: MapPoint, to: MapPoint, additive: boolean) => void;
  clearSelection: () => void;
  showActions: () => void;
  openNode: (node: WorldNode) => void;
  dropSeed: (event: DragEvent, node: WorldNode) => void;
  cellPrice: (point: MapPoint) => string;
  canExploreCell: (point: MapPoint) => boolean;
}
</script>
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { plotAt, plotCenter, plotOutline, plotState, buildMapScene, spacing } from '@/entities/world/mapScene';
import type { MapPoint } from '@/entities/world/coordinates';
import type { MapBounds, PlacedWorldItem, WorldMapData, WorldNode } from '@/entities/world/types';
import type { Modifiers } from './mapView';
import PanMap from './PanMap.vue';
import WorldMapScene from './WorldMapScene.vue';

const props = defineProps<BoardProps>();
const scene = computed(() => buildMapScene(props.map.items, props.map.cells, props.bounds));
const pan = ref<InstanceType<typeof PanMap>>();
const selecting = ref(false), outline = ref<MapPoint[]>([]);
const filter = ref(''), shown = ref(50);
const listing = computed(() => {
  const q = filter.value.trim().toLowerCase();
  return q ? scene.value.entries.filter(({ node }) => node.label.toLowerCase().includes(q)) : scene.value.entries;
});
watch(filter, () => { shown.value = 50; });
const point = computed(() => props.selection.at(-1));
const target = computed(() => point.value ? plotCenter(scene.value.grid, point.value)
  : scene.value.first?.marker ?? { x: scene.value.area.width / 2, y: scene.value.area.height / 2 });
function locate(point: MapPoint) {
  pan.value?.center(plotCenter(scene.value.grid, point));
}
defineExpose({ locate });
function showObject(node: WorldNode) {
  selecting.value = false;
  props.selectMarker(node);
  locate(node.coordinates);
}
function pick(p: MapPoint, event?: Modifiers) {
  props.choose(p, selecting.value ? { ctrlKey: true } : event);
}
function marker(id: number, event?: Modifiers) {
  const item = scene.value.entries.find(e => e.node.id === id);
  if (!item) return;
  if (selecting.value && item.node.type === 'BED' && !item.node.details.unlocked) {
    pick(item.node.coordinates);
    return;
  }
  if (!selecting.value) props.selectMarker(item.node, event);
}
function toggle() {
  selecting.value = !selecting.value;
  if (selecting.value && props.selectedNode && !(props.selectedNode.type === 'BED' && !props.selectedNode.details.unlocked)) props.clearSelection();
}
function step(delta: number) {
  const entries = scene.value.entries;
  if (!entries.length) return;
  const index = entries.findIndex(e => e.node.id === props.selectedNode?.id);
  const next = index < 0 ? (delta > 0 ? 0 : entries.length - 1) : (index + delta + entries.length) % entries.length;
  showObject(entries[next].node);
}
function preview(a?: MapPoint, b?: MapPoint) {
  const from = a && plotAt(scene.value.grid, a), to = b && plotAt(scene.value.grid, b, true);
  outline.value = from && to ? plotOutline(from, to) : [];
}
function range(a: MapPoint, b: MapPoint, additive: boolean) {
  const from = plotAt(scene.value.grid, a), to = plotAt(scene.value.grid, b, true);
  if (from && to) props.selectArea(from, to, additive);
}
function keys(e: KeyboardEvent) {
  if (!(e.target as Element).closest('.pan-map')) return;
  if (e.key === 'Escape') { selecting.value = false; props.clearSelection(); return; }
  if (!(e.shiftKey || e.ctrlKey || e.metaKey || selecting.value) || e.altKey) return;
  const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
  const dy = Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown');
  if (!dx && !dy) return;
  e.preventDefault(); e.stopPropagation();
  const p = point.value ?? plotAt(scene.value.grid, target.value);
  if (!p) return;
  const next = { x: p.x + dx, y: p.y + dy };
  if (!plotState(scene.value.grid, next)) return;
  if (selecting.value || e.ctrlKey || e.metaKey) props.choose(next, { ctrlKey: true });
  else props.choose(next);
  locate(next);
}
</script>
<template lang="pug">
.stage
  section.pane.board(@keydown.capture="keys")
    pan-map(ref="pan" :label="'Карта · ' + node.label + '. Shift и стрелки выбирают участок, Escape снимает выбор'" :min-span="5 * spacing" :area="scene.area" :focus="target" :selecting="selecting" @preview="preview" @range="range")
      template(#default="{ view, scale }")
        world-map-scene(:markers="scene.markers" :grid="scene.grid" :selection="selection" :view="view" :scale="scale" :selected="selectedNode?.id" :board="props" :outline="outline" :selecting="selecting" @choose="marker" @plot="pick")
      template(#navigation)
        .line.locate
          button.sq(aria-label="Предыдущий объект" :disabled="scene.entries.length < 2" @click="step(-1)")
            font-awesome-icon(icon="arrow-left" aria-hidden="true")
          button.center(@click="pan?.center()" aria-label="Показать выбор на карте" title="Показать на карте")
            font-awesome-icon(icon="crosshairs" aria-hidden="true")
            span {{ selectedNode?.label ?? (point ? point.x + ', ' + point.y : 'Центр') }}
          button.sq(aria-label="Следующий объект" :disabled="scene.entries.length < 2" @click="step(1)")
            font-awesome-icon(icon="arrow-right" aria-hidden="true")
  .legend.note(aria-label="Границы участков")
    span.open Приобретён
    span.discovered Исследован
    span.closed Новый
  .line.selection-tools
    button.multi(:aria-pressed="selecting" @click="toggle")
      font-awesome-icon(icon="list-check" aria-hidden="true")
      | Несколько
    button.count(v-if="selection.length" aria-live="polite" title="К действиям с выбранными участками" @click="showActions")
      | Выбрано · {{ selection.length }}
      font-awesome-icon(icon="arrow-down" aria-hidden="true")
    button.sq(v-if="selection.length" aria-label="Сбросить выбор участков" title="Снять выбор" @click="clearSelection")
      font-awesome-icon(icon="times" aria-hidden="true")
  .note(v-if="selecting") Касайтесь участков одного типа или обведите их рамкой. Повторное касание снимает выбор. Для перемещения карты выключите «Несколько».
  .note(v-else) Масштаб — колесо или два пальца. Ctrl — выбор, Shift — диапазон или рамка.
  details.pane.directory(v-if="scene.entries.length")
    summary Объекты · {{ scene.entries.length }}
    input(v-if="scene.entries.length > 6" v-model="filter" type="search" aria-label="Найти объект" placeholder="Поиск по названию")
    .places
      button(v-for="{ node: item, icon } in listing.slice(0, shown)" :key="item.id" :aria-pressed="item.id === selectedNode?.id" @click="showObject(item)")
        font-awesome-icon(:icon="icon" aria-hidden="true")
        span {{ item.label }}
        small {{ item.coordinates.x }}, {{ item.coordinates.y }}
      p.note(v-if="!listing.length") Ничего не найдено
    button(v-if="listing.length > shown" @click="shown += 50") Показать ещё
  .note(v-else) На этом уровне нет видимых объектов
</template>
<style scoped>
.stage { display: grid; min-width: 0; font-size: .875rem; --plot-open: #b8834f; --plot-discovered: #5ebdb0; --plot-closed: #686a72; gap: .55rem; }
.pane { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--panel-radius); min-width: 0; }
.board { overflow: hidden; }
.directory { padding: var(--panel-inset); }
.line { display: flex; align-items: center; justify-content: space-between; gap: .5rem; min-width: 0; }
.note { color: var(--text-muted); font-size: .8125rem; }
.stage :deep(button) {
  display: inline-flex; align-items: center; justify-content: center; min-width: 0; min-height: 2.75rem;
  padding: 0 .75rem; gap: .5rem; font: inherit; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--text);
  cursor: pointer; border: 1px solid var(--border); border-radius: var(--control-radius); background: var(--bg-surface-2);
}
.stage :deep(button.sq) { width: 2.75rem; flex: none; padding: 0; }
.stage :deep(button:hover:not(:disabled)) { color: var(--primary-hover); border-color: #9c5420; }
.stage :deep(button:disabled) { cursor: default; opacity: .56; }
.stage :deep(button svg) { flex: none; }
.legend { display: flex; justify-content: center; flex-wrap: wrap; gap: .35rem 1rem; }
.legend span { display: inline-flex; gap: .5rem; align-items: center; }
.legend span::before { content: ''; width: .65rem; height: .65rem; transform: scaleY(.72) rotate(45deg); border: 1.5px solid var(--plot-open); background: #2b2118; }
.legend .discovered::before { border-color: var(--plot-discovered); background: #142a29; }
.legend .closed::before { border: 1.5px dashed var(--plot-closed); background: #181819; }
.line.locate { flex: 1 0 8.25rem; gap: 0; }
.locate button.center { border: 0; flex: 1; background: transparent; }
.center svg, .places svg { color: var(--primary); }
.center span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
@media (max-width: 29rem) {
  .locate button.center { padding: 0; }
  .center span { display: none; }
}
.selection-tools { flex-wrap: wrap; }
.selection-tools button.count { background: transparent; padding-inline: .25rem; border-color: transparent; }
@media (max-width: 23rem) {
  .selection-tools { gap: .25rem; }
  .selection-tools button.multi { padding-inline: .5rem; }
  .selection-tools button.count svg { display: none; }
}
.selection-tools button.multi[aria-pressed="true"], .places button[aria-pressed="true"] { border-color: #b55f1e; background: var(--primary-soft); color: var(--primary); }
.directory summary { cursor: pointer; font-weight: 600; }
.directory input { background: var(--bg-base); color: var(--text); padding: 0 .75rem; width: 100%; min-width: 0; height: 2.75rem; border: 1px solid var(--border); border-radius: var(--control-radius); font: inherit; margin-top: .5rem; }
.places { display: grid; gap: .25rem; max-height: 17.75rem; overflow: auto; margin-top: .5rem; }
.stage .places button { display: grid; grid-template-columns: 1rem minmax(0, 1fr) auto; gap: .625rem; text-align: left; }
.places span { overflow-wrap: anywhere; }
.places small { color: var(--text-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>
