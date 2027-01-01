<script lang="ts">
export interface BoardProps {
  node: WorldNode;
  map: WorldMapData;
  bounds: MapBounds;
  occupied: (point: MapPoint) => boolean;
  equipment: (point: MapPoint) => PlacedWorldItem | undefined;
  selection: MapPoint[];
  canAdd: boolean;
  single: boolean;
  overview?: boolean;
  docked?: boolean;
  placementPreview?: boolean;
  space?: AtlasSpace;
  levels?: AtlasLevel[];
  viewport?: (frame: CameraFrame) => void;
  tiles?: AtlasTile[];
  geography?: AtlasTile[];
  boundary?: MapPoint[];
  focusTile?: (id: number) => void;
  prepare?: (id?: number, immediate?: boolean) => void;
  navigate?: (id: number, pivot: MapPoint) => void;
  selectedNode?: WorldNode;
  presence?: Record<number, number>;
  locationId?: number | null;
  playerMark?: number;
  choose: (point: MapPoint, mode?: MapPick) => void;
  selectMarker: (node: WorldNode, mode?: MapPick) => void;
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
import type { AtlasCamera } from '@/entities/world/atlasCamera';
import { atlasOrigin, blend, inLayer, layerView, type AtlasSpace, type AtlasLevel, type CameraFrame } from '@/entities/world/atlasSpace';
import { campsite, localPoint, tileAt, type AtlasTile } from '@/entities/world/campAtlas';
import { zoomTarget } from '@/entities/world/mapZoom';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { plotAt, plotCenter, plotOutline, plotState, buildMapScene, rowHeight, spacing, visibleMarkers } from '@/entities/world/mapScene';
import { occupiesCell, type MapPoint } from '@/entities/world/coordinates';
import type { MapBounds, PlacedWorldItem, WorldMapData, WorldNode } from '@/entities/world/types';
import type { MapPick } from '@/entities/world/mapSelection';
import PanMap from './PanMap.vue';
import WorldMapScene from './WorldMapScene.vue';

const props = defineProps<BoardProps>();
const emit = defineEmits<{ cameraChange: [] }>();
const scene = computed(() => {
  const b = props.bounds;
  const padded = { x: b.x - 4, y: b.y - 4, width: b.width + 8, height: b.height + 8 };
  const result = buildMapScene(props.map.items, props.map.cells, props.overview ? padded : b, props.space ? atlasOrigin : undefined);
  result.grid.bounds = b;
  if (props.tiles) {
    result.grid.regions = props.tiles.map(t => t.bounds);
  }
  return result;
});
const cameraZoom = ref(1);
function viewport(frame: CameraFrame) {
  cameraZoom.value = frame.zoom;
  props.viewport?.(frame);
}
const currentFactor = computed(() => props.space ? 5 ** (blend(props.space, cameraZoom.value).active - props.space.entry) : 1);
const layers = computed(() => {
  const space = props.space;
  if (!space || !props.levels) return [];
  return props.levels.map(level => {
    const { bounds, map, tiles, depth } = level;
    const drawing = buildMapScene(map.items, map.cells, bounds, atlasOrigin);
    drawing.grid.regions = tiles.map(t => t.bounds);
    const board = {
      ...props, bounds, map, tiles, docked: false, playerMark: undefined, selection: [], boundary: undefined,
      selectedNode: undefined, equipment: (p: MapPoint) => map.equipment_cells?.find(e => p.x === e.x && p.y === e.y),
      occupied: (p: MapPoint) => map.items.some(n => n.status !== 'archived' && occupiesCell(n, p)),
    };
    const campLayer = tiles.some(t => t.node.type === 'SETTLEMENT' || campsite(t.node));
    return { depth, factor: 5 ** (depth - space.entry), drawing, board, campLayer };
  });
});
// A delayed response can arrive after the wheel has already passed the whole
// blend interval. Fade the loaded camp in without moving the camera again.
const reveal = ref<{ city: number; progress: number }>();
watch(() => props.space?.depthLimit, (limit, city, cleanup) => {
  if (city === undefined || limit !== undefined || !props.space || typeof requestAnimationFrame !== 'function') return;
  if (!props.space.campSide && !(campsite(props.node) && props.levels?.some(level =>
    level.depth === city && level.tiles.some(t => t.node.type === 'SETTLEMENT' && t.node.id === props.node.parent_id)))) return;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let last = performance.now(), progress = 0;
  let frame: number;
  const fade = (now: number) => {
    // Mounting the detail canvas can consume a whole frame on a phone.
    progress += Math.min(.25, Math.max(0, now - last) / 140);
    last = Math.max(now, last);
    if (progress >= 1) { reveal.value = undefined; return; }
    reveal.value = { city, progress };
    frame = requestAnimationFrame(fade);
  };
  fade(last);
  cleanup(() => { cancelAnimationFrame(frame); reveal.value = undefined; });
});
const drawings = computed(() => {
  if (!props.space) return [];
  const { low, high, mix, active } = blend(props.space, cameraZoom.value);
  return layers.value.flatMap(layer => {
    let opacity = layer.depth === low ? 1 - mix : layer.depth === high ? mix : 0;
    const fade = reveal.value;
    if (fade && (low === fade.city || (low === fade.city + 1 && mix === 0))) {
      const detail = (low === fade.city ? mix : 1) * fade.progress;
      opacity = layer.depth === fade.city ? 1 - detail : layer.depth === fade.city + 1 ? detail : 0;
    }
    return opacity > 0 || layer.depth === active ? [{ ...layer, opacity, interactive: layer.depth === active }] : [];
  });
});
let pending: ReturnType<typeof setTimeout> | undefined;
function cancelZoom() { clearTimeout(pending); }
watch([() => props.selection, () => props.map, () => props.navigate], cancelZoom);
onScopeDispose(cancelZoom);
function destination(pixel: MapPoint, zoom: number, direction: number) {
  const point = plotAt(scene.value.grid, inLayer(pixel, currentFactor.value));
  const tile = point && props.tiles && tileAt(props.tiles, point);
  if (!props.tiles) return zoomTarget(props.node, props.map, zoom, direction, point);
  if (tile && point) return zoomTarget(tile.node, tile.map, zoom, direction, localPoint(tile, point));
  if (direction < 0 && zoom <= .65) return props.node.parent_id ?? undefined;
}
function hover(pixel: MapPoint, immediate = false) {
  if (!props.prepare) return;
  const id = props.space?.campSide === 'camp' ? undefined : destination(pixel, 1.8, 1);
  props.prepare(id, immediate);
}
let lastPan: MapPoint | undefined;
watch(() => props.tiles, (tiles, before) => {
  if (before?.[0] !== tiles?.[0]) lastPan = undefined;
  else if (lastPan) moved(lastPan);
});
watch(() => props.selection, () => { lastPan = undefined; });
function moved(pixel: MapPoint) {
  if (props.space) { props.prepare?.(); return; } // Cancel the hover timer as soon as a drag starts.
  if (!props.tiles || !props.focusTile) return;
  lastPan = pixel;
  const point = plotAt(scene.value.grid, pixel);
  const tile = point && tileAt(props.tiles, point);
  if (tile) props.focusTile(tile.node.id);
}
function magnify(zoom: number, pivot: MapPoint, pixel: MapPoint, direction: number, preview: boolean) {
  cancelZoom();
  if (!props.navigate || (!props.overview && (props.single || props.selection.length > 1))) return;
  const next = destination(pixel, zoom, direction);
  if (direction > 0) hover(pixel, true);
  if (!next || preview) return;
  if (props.overview) {
    if (direction < 0) moved(pixel);
    props.navigate(next, pivot);
  }
  else pending = setTimeout(() => props.navigate?.(next, pivot), 170);
}
const pan = ref<InstanceType<typeof PanMap>>();
const outline = ref<MapPoint[]>([]);
const point = computed(() => props.selection.at(-1));
const cellLabel = computed(() => {
  const p = point.value;
  if (!p) return '';
  const tile = props.tiles && tileAt(props.tiles, p);
  const { x, y } = tile ? localPoint(tile, p) : p;
  return x + ', ' + y;
});
const homeTile = computed(() => props.tiles?.find(t => t.node.id === props.node.id));
const home = computed(() => homeTile.value?.bounds ?? props.bounds);
const origin = computed(() => plotCenter(scene.value.grid, { x: home.value.x + Math.floor(home.value.width / 2), y: home.value.y + Math.floor(home.value.height / 2) }));
const target = computed(() => point.value ? plotCenter(scene.value.grid, point.value)
  : props.overview ? origin.value
  : scene.value.first?.marker ?? { x: scene.value.area.width / 2, y: scene.value.area.height / 2 });
function locate(point: MapPoint) {
  lastPan = undefined;
  const pixel = inLayer(plotCenter(scene.value.grid, point), 1 / currentFactor.value);
  if (props.overview) pan.value?.locate(pixel);
  else pan.value?.center(pixel);
}
function frameAt(pivot?: MapPoint, camera?: AtlasCamera) {
  cameraZoom.value = 1;
  const { x, y } = origin.value;
  pan.value?.frameAt(camera ? { x: x + camera.x, y: y + camera.y } : target.value, pivot, camera?.zoom);
}
function readCamera(): AtlasCamera | undefined {
  if (!pan.value) return;
  // The URL always addresses the actual map. A survey changes only its zoom.
  const survey = homeTile.value?.survey;
  const factor = currentFactor.value / 5 ** (survey?.path.length ?? 0);
  const centre = survey ? plotCenter(scene.value.grid, survey.source.offset) : origin.value;
  const v = layerView(pan.value.currentView(), factor);
  if (!(v.width && v.height)) return;
  return { x: v.x + v.width / 2 - centre.x, y: v.y + v.height / 2 - centre.y,
    zoom: pan.value.currentZoom() / factor };
}
function zoomCell(point: MapPoint) {
  if (!props.space) return;
  const pixel = inLayer(plotCenter(scene.value.grid, point), 1 / currentFactor.value);
  pan.value?.frameAt(pixel, { x: .5, y: .5 }, 5 * currentFactor.value, true);
}
function recenter() {
  const tile = point.value && props.tiles && tileAt(props.tiles, point.value);
  if (tile) props.focusTile?.(tile.node.id);
  pan.value?.center();
}
function markerVisible(id: number) {
  if (!pan.value) return false;
  const view = layerView(pan.value.currentView(), currentFactor.value);
  return visibleMarkers(scene.value.markers, view).some(m => m.nodes.some(n => n.id === id));
}
function controlPoint(point: MapPoint) {
  const camera = pan.value;
  if (!camera || !scene.value.grid) return;
  const view = camera.currentView(), scale = camera.currentScale();
  const p = inLayer(plotCenter(scene.value.grid, point), 1 / currentFactor.value);
  return { x: (p.x - view.x) * scale, y: (p.y - view.y) * scale,
    scale: scale / currentFactor.value, width: view.width * scale, height: view.height * scale };
}
defineExpose({
  controlPoint,
  locate, zoomCell, frameAt, markerVisible, readCamera,
  toolStart: (e: PointerEvent) => pan.value?.toolStart(e),
  toolEnd: (e: PointerEvent) => pan.value?.toolEnd(e),
  toolClick: (e: MouseEvent) => pan.value?.click(e),
});
function marker(id: number, mode: MapPick) {
  const node = props.map.items.find(n => n.id === id);
  if (node) props.selectMarker(node, mode);
}
function step(delta: number) {
  const entries = scene.value.entries;
  if (!entries.length) return;
  const index = entries.findIndex(e => e.node.id === props.selectedNode?.id);
  const next = index < 0 ? (delta > 0 ? 0 : entries.length - 1) : (index + delta + entries.length) % entries.length;
  const { node } = entries[next];
  props.selectMarker(node);
  locate(node.coordinates);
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
  if (e.key === 'Escape') { props.clearSelection(); return; }
  if (!(e.shiftKey || e.ctrlKey || e.metaKey) || e.altKey) return;
  const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
  const dy = Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown');
  if (!dx && !dy) return;
  e.preventDefault(); e.stopPropagation();
  const p = point.value ?? plotAt(scene.value.grid, target.value);
  if (!p) return;
  const next = { x: p.x + dx, y: p.y + dy };
  if (!plotState(scene.value.grid, next)) return;
  props.choose(next, e.ctrlKey || e.metaKey ? 'toggle' : 'single');
  locate(next);
}
</script>
<template lang="pug">
.stage
  section.pane.board(@keydown.capture="keys")
    pan-map(ref="pan" @camera-change="emit('cameraChange')" :space="space" @viewport="viewport" :label="'Карта · ' + node.label + '. Shift и стрелки выбирают участок, Escape снимает выбор'" :min-span="(overview ? 10.6 : 5) * spacing" :fit-height="overview ? 10.6 * rowHeight : undefined" @magnify="magnify" :track-pointer="!!prepare" @hover="hover" @pan="moved"  :area="scene.area" :focus="inLayer(target, 1 / currentFactor)" :single="single" @preview="preview" @range="range")
      template(#default="{ view, scale }")
        template(v-if="space")
          world-map-scene(v-for="d in drawings" :key="d.depth" overview :markers="d.drawing.markers" :grid="d.drawing.grid"
            :view="view" :factor="d.factor" :scale="scale / d.factor" :depth="d.depth" :data-depth="d.depth"
            :selection="d.interactive ? selection : []" :selected="d.interactive ? selectedNode?.id : undefined"
            :interactive="d.interactive" :board="d.interactive ? props : d.board" :class="{ 'camp-layer': d.campLayer }"
            :style="{ opacity: d.opacity, pointerEvents: d.interactive ? 'auto' : 'none' }"
            :inert="!d.interactive" :aria-hidden="!d.interactive" @choose="marker" @plot="choose")
        world-map-scene(v-else interactive :overview="overview" :markers="scene.markers" :grid="scene.grid" :selection="selection" :view="view" :scale="scale" :selected="selectedNode?.id" :board="props" :outline="outline" @choose="marker" @plot="choose")
      template(#navigation)
        button.recenter(v-if="overview" @click="recenter" title="Центр карты" aria-label="Показать выбор на карте")
          font-awesome-icon(icon="crosshairs" aria-hidden="true")
        .line.locate(v-else)
          button.sq(aria-label="Предыдущий объект" :disabled="scene.entries.length < 2" @click="step(-1)")
            font-awesome-icon(icon="arrow-left" aria-hidden="true")
          button.center(@click="pan?.center()" aria-label="Показать выбор на карте" title="Показать на карте")
            font-awesome-icon(icon="crosshairs" aria-hidden="true")
            span {{ selectedNode?.label ?? (point ? cellLabel : 'Центр') }}
          button.sq(aria-label="Следующий объект" :disabled="scene.entries.length < 2" @click="step(1)")
            font-awesome-icon(icon="arrow-right" aria-hidden="true")
  .legend.note(v-if="!overview" aria-label="Границы участков")
    span.open Приобретён
    span.discovered Исследован
    span.closed Новый
  .line.selection-tools(v-if="selection.length && !overview")
    button.count(aria-live="polite" title="К действиям с выбранными участками" @click="showActions")
      | Выбрано · {{ selection.length }}
      font-awesome-icon(icon="arrow-down" aria-hidden="true")
    span.note(v-if="canAdd && selection.length === 1") Можно выбрать ещё
    button.sq(aria-label="Сбросить выбор участков" title="Снять выбор" @click="clearSelection")
      font-awesome-icon(icon="times" aria-hidden="true")
</template>
<style scoped>
/* A global .01ms transition would put SVG positions and opacity one frame behind the camera. */
@media (prefers-reduced-motion: reduce) {
  .stage :deep(.camp-layer), .stage :deep(.camp-layer *) { transition-property: none; }
}
.stage { display: grid; min-width: 0; font-size: .875rem; --plot-open: #b8834f; --plot-discovered: #5ebdb0; --plot-closed: #686a72; gap: .55rem; }
.pane { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--panel-radius); min-width: 0; }
.board { overflow: hidden; }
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
.center svg { color: var(--primary); }
.center span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
@media (max-width: 29rem) {
  .locate button.center { padding: 0; }
  .center span { display: none; }
}
.selection-tools .note { flex: 1; text-align: center; }
.selection-tools button.count { color: var(--primary); background: var(--primary-soft); padding-inline: .5rem; }
@media (max-width: 23rem) {
  .selection-tools { gap: .25rem; }
  .selection-tools button.count svg { display: none; }
}
</style>
