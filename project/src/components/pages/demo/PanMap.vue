<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { MapPoint } from '@/entities/world/coordinates';
import { limitView, zoomView, type Area, type View } from '@/entities/demo/settlement';

const props = defineProps<{ area: Area; focus: MapPoint; label: string; minSpan?: number }>();
const pane = ref<HTMLElement>();
const view = shallowRef<View>({ width: 0, height: 0, x: 0, y: 0 });
const minZoom = .5, maxZoom = 2.5, step = .25;
const zoom = ref(1), baseScale = ref(1);
const scale = computed(() => baseScale.value * zoom.value);
const percent = computed(() => Math.round(zoom.value * 100) + '%');
const points = new Map<number, MapPoint>();
const dragging = ref(false);
let blockClick = false;
let pinch: { distance: number; point: MapPoint; view: View; zoom: number } | undefined;

function move(x: number, y: number) {
  view.value = limitView(props.area, { ...view.value, x, y });
}
function center() {
  move(props.focus.x - view.value.width / 2, props.focus.y - view.value.height / 2);
}
function resize() {
  const box = pane.value;
  if (!box || !box.clientWidth || !box.clientHeight) return;
  const old = view.value;
  baseScale.value = Math.max(box.clientHeight / props.area.height, Math.min(1, box.clientWidth / (props.minSpan || box.clientWidth)));
  const width = box.clientWidth / scale.value, height = box.clientHeight / scale.value;
  view.value = { ...old, width, height };
  if (!old.width) center();
  else move(old.x + (old.width - width) / 2, old.y + (old.height - height) / 2);
  if (pinch) beginPinch();
}
let observer: ResizeObserver | undefined;
onMounted(() => {
  resize();
  if (typeof ResizeObserver !== 'undefined' && pane.value) {
    observer = new ResizeObserver(resize);
    observer.observe(pane.value);
  }
});
onScopeDispose(() => observer?.disconnect());
watch([() => props.area, () => props.focus], center);
defineExpose({ center });

function anchor(x: number, y: number) {
  const rect = pane.value!.getBoundingClientRect();
  return { x: (x - rect.left) / rect.width, y: (y - rect.top) / rect.height };
}
function setZoom(value: number, point = { x: .5, y: .5 }, origin = { zoom: zoom.value, view: view.value, point }) {
  const next = Math.max(minZoom, Math.min(maxZoom, value));
  view.value = zoomView(props.area, origin.view, next / origin.zoom, origin.point, point);
  zoom.value = next;
}
function wheel(e: WheelEvent) {
  if (!e.deltaY || e.ctrlKey || e.metaKey || points.size) return;
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
  const delta = Math.min(300, Math.max(-300, e.deltaY * unit));
  setZoom(zoom.value * 1.25 ** (-delta / 100), anchor(e.clientX, e.clientY));
}

function measurePinch() {
  const [a, b] = points.values();
  const point = anchor((a.x + b.x) / 2, (a.y + b.y) / 2);
  return { point, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
}
function beginPinch() {
  pinch = { ...measurePinch(), view: view.value, zoom: zoom.value };
}
function capture() {
  dragging.value = true;
  blockClick = true;
  // A marker can leave the rendered area during a long drag or pinch.
  for (const id of points.keys()) pane.value?.setPointerCapture(id);
}
function start(e: PointerEvent) {
  if (e.button !== 0 || points.size >= 2 || points.has(e.pointerId)) return;
  if (points.size ? e.pointerType !== 'touch' : !e.isPrimary) return;
  points.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (points.size === 2) {
    capture();
    beginPinch();
  } else {
    blockClick = false;
    // Keep an ordinary tap targeted at the original button.
    (e.target as Element).setPointerCapture(e.pointerId);
  }
}
function pan(e: PointerEvent) {
  const previous = points.get(e.pointerId);
  if (!previous) return;
  const dx = previous.x - e.clientX, dy = previous.y - e.clientY;
  if (!dragging.value && dx * dx + dy * dy < 36) return;
  if (!dragging.value) capture();
  points.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch) {
    const { distance, point } = measurePinch();
    setZoom(pinch.zoom * distance / pinch.distance, point, pinch);
  } else {
    move(view.value.x + dx / scale.value, view.value.y + dy / scale.value);
  }
}
function end(e: PointerEvent) {
  if (e.type === 'lostpointercapture' && pane.value?.hasPointerCapture(e.pointerId)) return;
  if (!points.delete(e.pointerId)) return;
  pinch = undefined;
  // If one finger remains, continue panning from its last position.
  if (!points.size) dragging.value = false;
}
// A fast swipe can start a browser fling and consume the next tap outside the map.
function preventFling(e: TouchEvent) {
  if (dragging.value && e.cancelable) e.preventDefault();
}
function click(e: MouseEvent) {
  if (blockClick && e.detail !== 0) {
    e.preventDefault();
    e.stopPropagation();
  }
  blockClick = false;
}
function keys(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const { x, y } = view.value;
  const distance = 90 / scale.value;
  switch (e.key) {
    case 'ArrowLeft': move(x - distance, y); break;
    case 'ArrowRight': move(x + distance, y); break;
    case 'ArrowUp': move(x, y - distance); break;
    case 'ArrowDown': move(x, y + distance); break;
    case 'Home': center(); break;
    case '+': case '=': setZoom(zoom.value + step); break;
    case '-': setZoom(zoom.value - step); break;
    case '0': setZoom(1); break;
    default: return;
  }
  e.preventDefault();
}
</script>
<template lang="pug">
.pan-map(ref="pane" tabindex="0" role="group" :class="{ dragging, overview: scale < .8, distant: scale < .45 }" :aria-label="label + '. Движение стрелками, плюс и минус меняют масштаб, 0 возвращает 100%, Home показывает выбранный объект.'" @wheel="wheel" @pointerdown="start" @pointermove="pan" @pointerup="end" @pointercancel="end" @lostpointercapture="end" @touchmove="preventFling" @click.capture="click" @keydown="keys" @dragstart.prevent)
  slot(:view="view")
.map-tools
  slot(name="navigation")
  .zoom(role="group" aria-label="Масштаб карты")
    button.sq(type="button" aria-label="Отдалить карту" title="Отдалить (−)" :disabled="zoom <= minZoom" @click="setZoom(zoom - step)") −
    button.percent(type="button" :aria-label="'Масштаб ' + percent + '. Вернуть 100%'" title="Вернуть 100% (0)" @click="setZoom(1)") {{ percent }}
    button.sq(type="button" aria-label="Приблизить карту" title="Приблизить (+)" :disabled="zoom >= maxZoom" @click="setZoom(zoom + step)") +
</template>
<style scoped>
.pan-map { position: relative; overflow: clip; isolation: isolate; aspect-ratio: 1.08; width: 100%; max-height: 27rem; background: #493426; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; cursor: grab; }
.pan-map:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
.pan-map.dragging, .pan-map.dragging :deep(*) { cursor: grabbing; }
.pan-map :deep(button > *), .pan-map :deep(svg) { pointer-events: none; }
.map-tools, .zoom { display: flex; align-items: center; }
.map-tools { padding: .375rem; gap: .375rem; justify-content: center; flex-wrap: wrap; }
.zoom { touch-action: manipulation; }
.zoom button.sq { font-size: 1.25rem; }
.zoom button:first-child { border-radius: var(--control-radius) 0 0 var(--control-radius); }
.zoom button:last-child { border-radius: 0 var(--control-radius) var(--control-radius) 0; }
.zoom button.percent { border-inline: 0; border-radius: 0; padding: 0; width: 3.5rem; font-size: .8125rem; color: var(--primary); }
@media (min-width: 60rem) { .pan-map { max-height: none; height: 30rem; } }
@media (max-height: 31rem) { .pan-map { height: 56svh; } }
</style>
