<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { AtlasSpace, CameraFrame } from '@/entities/world/atlasSpace';
import type { MapPoint } from '@/entities/world/coordinates';
import { limitView, mapLayer, zoomView, type Area, type View } from '@/entities/world/mapScene';
import WorldRim from './WorldRim.vue';

const props = defineProps<{ area: Area; focus: MapPoint; label: string; minSpan?: number; fitHeight?: number; single?: boolean; trackPointer?: boolean; space?: AtlasSpace }>();
const emit = defineEmits<{
  viewport: [frame: CameraFrame];
  cameraChange: [];
  magnify: [zoom: number, anchor: MapPoint, point: MapPoint, direction: number, preview: boolean];
  hover: [point: MapPoint, immediate?: boolean];
  pan: [point: MapPoint];
  range: [start: MapPoint, end: MapPoint, additive: boolean]; preview: [start?: MapPoint, end?: MapPoint] }>();
let holdTimer: ReturnType<typeof setTimeout> | undefined;
let selection: { start: MapPoint; rect: DOMRect; additive: boolean } | undefined;
function position(e: PointerEvent, rect: DOMRect) {
  const p = anchor(e.clientX, e.clientY, rect);
  return { x: view.x + p.x * view.width, y: view.y + p.y * view.height };
}
function cancelRange() {
  clearTimeout(holdTimer);
  if (selection) emit('preview');
  selection = undefined;
}
const pane = ref<HTMLElement>();
const plane = ref<HTMLElement>();
const rim = ref<InstanceType<typeof WorldRim>>();
let cameraMoved = false;
let view: View = { width: 0, height: 0, x: 0, y: 0 };
const minZoom = computed(() => props.space?.minZoom ?? .5);
const maxZoom = computed(() => props.space?.maxZoom ?? 2.5);
const step = .25;
let pivotPoint: MapPoint | undefined, track = false;
let animation: number | undefined, targetZoom = 1;
let zoomAnchor: MapPoint, lastTick = 0, finish = 0;
let zoom = 1, baseScale = 1;
const layer = shallowRef(mapLayer(view, 1, false));
const displayedZoom = ref(1);
const percent = computed(() => {
  const z = displayedZoom.value;
  if (z >= 10) return '×' + Math.round(z);
  if (z < .1) return '÷' + Math.round(1 / z);
  return Math.round(z * 100) + '%';
});
const planeStyle = computed(() => {
  const { bounds, scale } = layer.value;
  return { width: bounds.width * scale + 'px', height: bounds.height * scale + 'px' };
});
const points = new Map<number, MapPoint>();
const dragging = ref(false);
let blockClick = false;
let pinch: { distance: number; point: MapPoint; view: View; zoom: number; rect: DOMRect } | undefined;
let frame: number | undefined, wheelTimer: ReturnType<typeof setTimeout> | undefined;
let readoutTimer: ReturnType<typeof setTimeout> | undefined;

// Updating the text triggers layout. Sample it during continuous zoom and
// always show the exact value as soon as the gesture ends.
function showZoom() {
  clearTimeout(readoutTimer);
  readoutTimer = undefined;
  if (displayedZoom.value === zoom) return;
  displayedZoom.value = zoom;
  if (pinch || wheelTimer !== undefined) readoutTimer = setTimeout(showZoom, 100);
}

// Most frames only translate the cached layer. Updating its transform directly
// keeps panning out of the Vue render cycle until the visible region changes.
function paint() {
  frame = undefined;
  if (props.space) emit('viewport', { view, zoom, pivot: pivotPoint, track });
  emit('cameraChange');
  const scale = baseScale * zoom;
  if (props.space) rim.value?.draw(props.space, view, scale, cameraMoved);
  cameraMoved = false;
  layer.value = mapLayer(view, scale, dragging.value || wheelTimer !== undefined || animation !== undefined, layer.value);
  if (readoutTimer === undefined || (!pinch && wheelTimer === undefined)) showZoom();
  const { x, y } = layer.value.bounds;
  if (plane.value) {
    plane.value.style.transform = `translate3d(${(x - view.x) * scale}px, ${(y - view.y) * scale}px, 0) scale(${scale / layer.value.scale})`;
  }
}
function redraw() {
  if (dragging.value || wheelTimer !== undefined) {
    if (frame === undefined) frame = requestAnimationFrame(paint);
  } else {
    if (frame !== undefined) cancelAnimationFrame(frame);
    paint();
  }
}
function move(x: number, y: number) {
  const moved = { ...view, x, y };
  view = props.space ? props.space.limit(moved) : limitView(props.area, moved);
  redraw();
}
function dragTo(x: number, y: number) {
  cameraMoved = true;
  track = true;
  pivotPoint = undefined;
  move(x, y);
  emit('pan', { x: view.x + view.width / 2, y: view.y + view.height / 2 });
}
function center(point: MapPoint = props.focus) {
  stopZoom();
  track = false;
  pivotPoint = undefined;
  move(point.x - view.width / 2, point.y - view.height / 2);
}
// On narrow screens the object list is below the map. A choice there can
// otherwise center an object while the entire map stays above the viewport.
function locate(point: MapPoint) {
  center(point);
  const box = pane.value?.getBoundingClientRect();
  if (box && (box.top < 0 || box.bottom > window.innerHeight)) {
    pane.value?.scrollIntoView({ block: 'center' });
  }
}
// Tab can reach a button in the reserved border outside the clipped viewport.
function reveal(e: FocusEvent) {
  const target = e.target as Element;
  if (points.size || target === pane.value || !target.matches(':focus-visible')) return;
  const box = pane.value!.getBoundingClientRect(), item = target.getBoundingClientRect();
  const dx = Math.min(0, item.left - box.left) + Math.max(0, item.right - box.right);
  const dy = Math.min(0, item.top - box.top) + Math.max(0, item.bottom - box.bottom);
  if (dx || dy) move(view.x + dx / (baseScale * zoom), view.y + dy / (baseScale * zoom));
}
function resize(initial?: { point: MapPoint; pivot: MapPoint }) {
  const paneEl = pane.value;
  if (!paneEl) return;
  // Match the fractional CSS pixels used by anchor(). Rounding the pane to
  // clientWidth/Height magnifies a subpixel offset at every atlas level.
  const box = props.space ? paneEl.getBoundingClientRect() : { width: paneEl.clientWidth, height: paneEl.clientHeight };
  if (!box.width || !box.height) return;
  const old = view;
  const across = Math.min(1, box.width / (props.minSpan || box.width));
  baseScale = props.fitHeight
    ? Math.min(across, box.height / props.fitHeight)
    : Math.max(box.height / props.area.height, across);
  const width = box.width / (baseScale * zoom), height = box.height / (baseScale * zoom);
  view = { ...old, width, height };
  if (initial) move(initial.point.x - initial.pivot.x * width, initial.point.y - initial.pivot.y * height);
  else if (!old.width) center();
  else move(old.x + (old.width - width) / 2, old.y + (old.height - height) / 2);
  if (pinch) beginPinch();
}
let observer: ResizeObserver | undefined;
onMounted(() => {
  resize();
  if (typeof ResizeObserver !== 'undefined' && pane.value) {
    observer = new ResizeObserver(() => resize());
    observer.observe(pane.value);
  }
});
onScopeDispose(() => {
  observer?.disconnect();
  stopZoom();
  clearTimeout(holdTimer);
  if (frame !== undefined) cancelAnimationFrame(frame);
  clearTimeout(wheelTimer);
  clearTimeout(readoutTimer);
});
// Selection updates the Home target without moving the viewport.
watch([() => props.area.width, () => props.area.height], () => { if (!props.space) center(); });
// Position a new level at the pointer that selected it. Changing the level
// is a camera operation and must not trigger another magnification event.
function frameAt(point: MapPoint, pivot: MapPoint = { x: .5, y: .5 }, magnification = 1, follow = false) {
  stopZoom();
  pivotPoint = follow ? pivot : undefined;
  track = follow;
  suppressTail = !props.space && wheelTimer !== undefined;
  clearTimeout(wheelTimer);
  wheelTimer = undefined;
  if (frame !== undefined) cancelAnimationFrame(frame);
  frame = undefined;
  clearTimeout(readoutTimer);
  readoutTimer = undefined;
  zoom = Math.max(minZoom.value, Math.min(maxZoom.value, magnification));
  resize({ point, pivot });
}
defineExpose({ toolStart, toolEnd, click, center, frameAt, locate, currentScale: () => baseScale * zoom, currentZoom: () => zoom, currentView: () => ({ ...view }) });

function anchor(x: number, y: number, rect = pane.value!.getBoundingClientRect()) {
  return { x: (x - rect.left) / rect.width, y: (y - rect.top) / rect.height };
}
function setZoom(value: number, point = { x: .5, y: .5 }, origin = { zoom, view, point }, painting = false) {
  const next = Math.max(minZoom.value, Math.min(maxZoom.value, value));
  const direction = Math.sign(next - zoom);
  view = zoomView(props.area, origin.view, next / origin.zoom, origin.point, point, props.space?.limit);
  zoom = next;
  if (direction) cameraMoved = true;
  track = true;
  pivotPoint = point;
  if (painting) paint();
  else redraw();
  if (!props.space && direction) {
    const pixel = { x: view.x + point.x * view.width, y: view.y + point.y * view.height };
    if (pinch) pinchTarget = { point, pixel, direction };
    emit('magnify', zoom, point, pixel, direction, !!pinch);
  }
}
function stopZoom() {
  if (animation !== undefined) cancelAnimationFrame(animation);
  animation = undefined;
  targetZoom = zoom;
}
// Integrate wheel notches in log space. Reversing interrupts the same camera
// immediately. No new route, zoom reset or wait for the next map response.
function glide(factor: number, anchor: MapPoint) {
  const now = performance.now();
  const reverse = (targetZoom - zoom) * (factor - 1) < 0;
  if (animation === undefined || reverse) targetZoom = zoom;
  targetZoom = Math.min(maxZoom.value, Math.max(minZoom.value, targetZoom * factor));
  zoomAnchor = anchor;
  finish = now + 160;
  // A trackpad can send several events before a single display frame.
  // Change the destination without cancelling the already scheduled frame.
  if (animation !== undefined) return;
  lastTick = now;
  animation = requestAnimationFrame(tick);
}
function tick(now: number) {
  const t = now >= finish ? 1 : Math.max(0, (now - lastTick) / (finish - lastTick));
  const next = zoom * (targetZoom / zoom) ** (1 - (1 - t) ** 3);
  lastTick = Math.max(lastTick, now);
  animation = t < 1 ? requestAnimationFrame(tick) : undefined;
  if (frame !== undefined) cancelAnimationFrame(frame);
  setZoom(next, zoomAnchor, undefined, true);
}
function stepZoom(delta: number) {
  clearTimeout(wheelTimer);
  wheelTimer = undefined;
  if (props.space) {
    if (delta) glide(1.38 ** Math.sign(delta), { x: .5, y: .5 });
    else { stopZoom(); setZoom(1); }
  } else setZoom(delta ? zoom + delta : 1);
}
let lastWheel = 0, lastWheelSign = 0, suppressTail = false;
function wheel(e: WheelEvent) {
  if (!e.deltaY || e.ctrlKey || e.metaKey || points.size) return;
  e.preventDefault();
  const tail = suppressTail && e.timeStamp - lastWheel < 140 && Math.sign(e.deltaY) === lastWheelSign;
  lastWheel = e.timeStamp;
  lastWheelSign = Math.sign(e.deltaY);
  if (tail) return;
  suppressTail = false;
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
  const delta = Math.min(300, Math.max(-300, e.deltaY * unit));
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(() => { wheelTimer = undefined; redraw(); }, 120);
  const point = anchor(e.clientX, e.clientY);
  if (props.space) glide(1.38 ** (-delta / 100), point);
  else setZoom(zoom * 1.25 ** (-delta / 100), point);
}

function measurePinch(rect: DOMRect) {
  const [a, b] = points.values();
  const point = anchor((a.x + b.x) / 2, (a.y + b.y) / 2, rect);
  return { point, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
}
let pinchTarget: { point: MapPoint; pixel: MapPoint; direction: number } | undefined;
function beginPinch() {
  const rect = pane.value!.getBoundingClientRect();
  pinch = { ...measurePinch(rect), view, zoom, rect };
  emit('hover', { x: view.x + pinch.point.x * view.width, y: view.y + pinch.point.y * view.height }, true);
}
function capture() {
  dragging.value = true;
  blockClick = true;
  // A marker can leave the rendered area during a long drag or pinch.
  for (const id of points.keys()) pane.value?.setPointerCapture(id);
}
function beginRange(e: PointerEvent) {
  const rect = pane.value!.getBoundingClientRect();
  const start = position(e, rect);
  selection = { start, rect, additive: e.ctrlKey || e.metaKey };
  if (!e.shiftKey) emit('preview', start, start);
}
// The toolbar overlays the map but is a sibling of the pointer surface.
// A touch in each must not become either a drag or a button activation.
let toolTouch: number | undefined;
function cancelMixedTouch() {
  cancelRange();
  points.clear();
  pinch = undefined;
  pinchTarget = undefined;
  blockClick = true;
  if (dragging.value) {
    dragging.value = false;
    redraw();
  }
}
function toolStart(e: PointerEvent) {
  if (e.isPrimary) {
    blockClick = false;
    if (e.pointerType === 'touch') {
      toolTouch = e.pointerId;
      (e.target as Element).setPointerCapture(e.pointerId);
    }
  } else if (e.pointerType === 'touch' && (points.size || toolTouch !== undefined)) cancelMixedTouch();
}
function toolEnd(e: PointerEvent) {
  if (toolTouch === e.pointerId) toolTouch = undefined;
}
function start(e: PointerEvent) {
  if (e.pointerType === 'touch' && !e.isPrimary && toolTouch !== undefined) return cancelMixedTouch();
  if (e.button !== 0 || points.size >= 2 || points.has(e.pointerId)) return;
  if (points.size ? e.pointerType !== 'touch' : !e.isPrimary) return;
  stopZoom();
  points.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (points.size === 2) {
    cancelRange();
    capture();
    beginPinch();
  } else {
    blockClick = false;
    if (!props.single) {
      if (e.shiftKey) beginRange(e);
      // A stationary finger starts a rectangle. Moving immediately still pans.
      else if (e.pointerType === 'touch') holdTimer = setTimeout(() => beginRange(e), 450);
    }
    // Keep an ordinary tap targeted at the original button.
    (e.target as Element).setPointerCapture(e.pointerId);
  }
}
function pan(e: PointerEvent) {
  const previous = points.get(e.pointerId);
  if (!previous) {
    if (props.trackPointer && !points.size && e.pointerType === 'mouse') emit('hover', position(e, pane.value!.getBoundingClientRect()));
    return;
  }
  const dx = previous.x - e.clientX, dy = previous.y - e.clientY;
  if (!dragging.value && dx * dx + dy * dy < 36) return;
  if (!dragging.value) { clearTimeout(holdTimer); capture(); }
  points.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (selection) {
    emit('preview', selection.start, position(e, selection.rect));
  } else if (pinch) {
    const { distance, point } = measurePinch(pinch.rect);
    setZoom(pinch.zoom * distance / pinch.distance, point, pinch);
  } else {
    dragTo(view.x + dx / (baseScale * zoom), view.y + dy / (baseScale * zoom));
  }
}
function end(e: PointerEvent) {
  if (e.type === 'lostpointercapture' && pane.value?.hasPointerCapture(e.pointerId)) return;
  if (!points.delete(e.pointerId)) return;
  if (selection && dragging.value && e.type === 'pointerup') {
    emit('range', selection.start, position(e, selection.rect), selection.additive);
  }
  cancelRange();
  pinch = undefined;
  if (pinchTarget && e.type === 'pointerup') {
    emit('magnify', zoom, pinchTarget.point, pinchTarget.pixel, pinchTarget.direction, false);
  }
  pinchTarget = undefined;
  showZoom();
  // If one finger remains, continue panning from its last position.
  if (!points.size && dragging.value) {
    dragging.value = false;
    redraw();
  }
}
// A fast swipe can start a browser fling and consume the next tap outside the map.
function preventFling(e: TouchEvent) {
  if (dragging.value && e.cancelable) e.preventDefault();
}
// Both contacts can produce a click. A new pointerdown enables taps again.
function click(e: MouseEvent) {
  if (blockClick && e.detail !== 0) {
    e.preventDefault();
    e.stopPropagation();
  }
}
function keys(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const { x, y } = view;
  const distance = 90 / (baseScale * zoom);
  switch (e.key) {
    case 'ArrowLeft': dragTo(x - distance, y); break;
    case 'ArrowRight': dragTo(x + distance, y); break;
    case 'ArrowUp': dragTo(x, y - distance); break;
    case 'ArrowDown': dragTo(x, y + distance); break;
    case 'Home': center(); break;
    case '+': case '=': stepZoom(step); break;
    case '-': stepZoom(-step); break;
    case '0': stepZoom(0); break;
    default: return;
  }
  e.preventDefault();
}
</script>
<template lang="pug">
.pan-map(ref="pane" tabindex="0" role="group" :class="{ dragging }" :aria-label="label + '. Движение стрелками, плюс и минус меняют масштаб, 0 возвращает 100%, Home показывает выбранный объект.'" @wheel="wheel" @pointerdown="start" @pointermove="pan" @pointerup="end" @pointercancel="end" @lostpointercapture="end" @touchmove="preventFling" @click.capture="click" @keydown="keys" @focusin="reveal" @dragstart.prevent @contextmenu.prevent)
  .map-plane(ref="plane" :style="planeStyle")
    slot(:view="layer.bounds" :scale="layer.scale")
  world-rim(v-if="space" ref="rim")
.map-tools(@pointerdown="toolStart" @pointerup="toolEnd" @pointercancel="toolEnd" @lostpointercapture="toolEnd" @click.capture="click")
  slot(name="navigation")
  .zoom(role="group" aria-label="Масштаб карты")
    button.sq(type="button" aria-label="Отдалить карту" title="Отдалить (−)" :disabled="displayedZoom <= minZoom" @click="stepZoom(-step)") −
    button.percent(type="button" :aria-label="'Масштаб ' + percent + '. Вернуть 100%'" title="Вернуть 100% (0)" @click="stepZoom(0)") {{ percent }}
    button.sq(type="button" aria-label="Приблизить карту" title="Приблизить (+)" :disabled="displayedZoom >= maxZoom" @click="stepZoom(step)") +
</template>
<style scoped>
.pan-map { position: relative; overflow: clip; isolation: isolate; aspect-ratio: 1.08; width: 100%; max-height: 27rem; background: var(--bg-base); touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; cursor: grab; }
.pan-map:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
.map-plane { position: absolute; top: 0; left: 0; contain: layout paint; transform-origin: 0 0; will-change: transform; }
@media (hover: hover) { .pan-map.dragging, .pan-map.dragging :deep([role="button"]) { cursor: grabbing; } }
.map-tools, .zoom { display: flex; align-items: center; }
.map-tools { padding: .375rem; gap: .375rem; justify-content: center; flex-wrap: wrap; }
.zoom { touch-action: manipulation; }
.zoom button { cursor: pointer; min-height: 2.75rem; min-width: 2.75rem; border: 1px solid var(--border); background: var(--bg-surface-2); color: var(--text); font-weight: 600; }
.zoom button:disabled { opacity: .5; cursor: default; }
.zoom button.sq { font-size: 1.25rem; }
.zoom button:first-child { border-radius: var(--control-radius) 0 0 var(--control-radius); }
.zoom button:last-child { border-radius: 0 var(--control-radius) var(--control-radius) 0; }
.zoom button.percent { border-inline: 0; border-radius: 0; padding: 0; width: 3.5rem; font-size: .8125rem; color: var(--primary); }
@media (min-width: 60rem) { .pan-map { max-height: none; height: 30rem; } }
@media (max-height: 31rem) { .pan-map { height: 56svh; } }
</style>
