<script setup lang="ts">
import { onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { MapPoint } from '@/entities/world/coordinates';
import { limitView, type Area, type View } from '@/entities/demo/settlement';

const props = defineProps<{ area: Area; focus: MapPoint; label: string; minSpan?: number; fixed?: boolean }>();
const pane = ref<HTMLElement>();
const view = shallowRef<View>({ width: 0, height: 0, x: 0, y: 0 });
let pointer: { id: number; x: number; y: number; origin: View } | undefined;
const dragging = ref(false);
let scale = 1;
let blockClick = false;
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
  // Use map units throughout so that a building always stays under the finger.
  scale = Math.max(box.clientHeight / props.area.height, Math.min(1, box.clientWidth / (props.minSpan || box.clientWidth)));
  const width = box.clientWidth / scale, height = box.clientHeight / scale;
  view.value = { ...old, width, height };
  if (!old.width) center();
  else move(old.x + (old.width - width) / 2, old.y + (old.height - height) / 2);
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

function start(e: PointerEvent) {
  if (e.button !== 0 || !e.isPrimary || pointer) return;
  blockClick = false;
  pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, origin: view.value };
  // Capture on the pressed button to keep normal taps working.
  (e.target as Element).setPointerCapture(e.pointerId);
}
function pan(e: PointerEvent) {
  if (!pointer || e.pointerId !== pointer.id) return;
  const dx = pointer.x - e.clientX, dy = pointer.y - e.clientY;
  if (!dragging.value && dx * dx + dy * dy < 36) return;
  if (!dragging.value) {
    dragging.value = true;
    blockClick = true;
    // The original marker can leave the viewport during a long drag.
    pane.value?.setPointerCapture(e.pointerId);
  }
  move(pointer.origin.x + dx / scale, pointer.origin.y + dy / scale);
}
function end(e: PointerEvent) {
  if (pointer?.id !== e.pointerId) return;
  if (e.type === 'lostpointercapture' && pane.value?.hasPointerCapture(e.pointerId)) return;
  pointer = undefined;
  dragging.value = false;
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
function arrows(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const { x, y } = view.value;
  switch (e.key) {
    case 'ArrowLeft': move(x - 90, y); break;
    case 'ArrowRight': move(x + 90, y); break;
    case 'ArrowUp': move(x, y - 90); break;
    case 'ArrowDown': move(x, y + 90); break;
    case 'Home': center(); break;
    default: return;
  }
  e.preventDefault();
}
</script>
<template lang="pug">
slot(v-if="fixed" :view="view")
.pan-map(v-else ref="pane" tabindex="0" role="group" :class="{ dragging }" :aria-label="label + '. Двигайте карту пальцем, мышью или стрелками. Home — к выбранному объекту.'" @pointerdown="start" @pointermove="pan" @pointerup="end" @pointercancel="end" @lostpointercapture="end" @touchmove="preventFling" @click.capture="click" @keydown="arrows" @dragstart.prevent)
  slot(:view="view")
</template>
<style scoped>
.pan-map { position: relative; overflow: clip; isolation: isolate; height: clamp(14rem, 42svh, 27rem); background: #39462f; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; cursor: grab; }
.pan-map:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
.pan-map.dragging, .pan-map.dragging :deep(*) { cursor: grabbing; }
.pan-map :deep(button > *), .pan-map :deep(svg) { pointer-events: none; }
@media (min-width: 60rem) { .pan-map { height: clamp(24rem, 56svh, 32rem); } }
@media (max-height: 31rem) { .pan-map { height: 56svh; } }
</style>
