<script lang="ts">
let nextScene = 0;
</script>
<script setup lang="ts">
import { computed, ref } from 'vue';
import { landmark, rowHeight, settlementIcon, spacing, visibleMarkers, type Marker, type View } from '@/entities/demo/settlement';

const props = defineProps<{ markers: Map<string, Marker>; view: View; scale: number; selected?: number }>();
const emit = defineEmits<{ choose: [id: number] }>();
const prefix = `settlement-${++nextScene}-`;
const focused = ref<number>();

// Keep SVG coordinates small on sparse maps without moving every marker on each pan.
const frame = computed(() => ({ x: props.view.x % 1024, y: props.view.y % 1024 }));

// Measure only displayed captions. SVG text remains in screen pixels after zoom settles.
const metrics = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
const font = '600 12px Inter, system-ui, sans-serif';
if (metrics) metrics.font = font;
function caption(name: string, suffix: string) {
  const width = (s: string) => metrics?.measureText(s + suffix).width ?? s.length * 7;
  const max = spacing * Math.max(1, props.scale) - 12;
  if (width(name) > max) {
    const chars = Array.from(name);
    let lo = 0, hi = chars.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (width(chars.slice(0, mid).join('') + '…') <= max) lo = mid;
      else hi = mid;
    }
    name = chars.slice(0, lo).join('') + '…';
  }
  return name + suffix;
}
const visible = computed(() => visibleMarkers(props.markers, props.view).map(marker => {
  const index = marker.nodes.findIndex(n => n.id === props.selected);
  const node = marker.nodes[Math.max(0, index)];
  const kind = landmark(node);
  const target = marker.nodes[index + 1] ?? marker.nodes[0];
  const suffix = marker.nodes.length > 1 ? ' ×' + marker.nodes.length : '';
  const active = index >= 0;
  const show = props.scale >= .8 || (props.scale >= .45 && (active || focused.value === node.id));
  const x = marker.x - (props.view.x - frame.value.x), y = marker.y - (props.view.y - frame.value.y);
  return {
    key: marker.x + ':' + marker.y, x, y, node, kind, active, target,
    icon: settlementIcon(node, kind),
    name: node.label + suffix,
    label: show ? caption(node.label, suffix) : null,
  };
}));
const icons = computed(() => [...new Set(visible.value.map(m => m.icon))]);

// Delegate interaction to the scene so entering/leaving the viewport doesn't
// allocate a new set of listeners for each marker.
function activate(e: KeyboardEvent | MouseEvent) {
  const button = (e.target as Element).closest<SVGGElement>('.landmark');
  if (!button) return;
  if ('key' in e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (e.repeat) return;
  }
  emit('choose', Number(button.dataset.targetId));
}
function focus(e: FocusEvent) {
  const button = e.target as SVGGElement;
  if (button.matches('.landmark:focus-visible')) focused.value = Number(button.dataset.nodeId);
}
</script>
<template lang="pug">
svg.terrain(v-if="view.width && view.height" :viewBox="[frame.x, frame.y, view.width, view.height].join(' ')" preserveAspectRatio="none"
  role="group" tabindex="-1" aria-label="Объекты на карте" @click="activate" @keydown="activate" @focusin="focus" @focusout="focused = undefined")
  defs
    g(v-for="icon in icons" :key="icon" :id="prefix + icon")
      rect(:x="-spacing / 2" :y="-rowHeight" :width="spacing" :height="rowHeight * 2" fill="transparent")
      circle.marker(r="35" vector-effect="non-scaling-stroke")
      font-awesome-icon(:icon="icon" x="-17" y="-17" width="34" height="34" aria-hidden="true")
  g.landmark(v-for="{ key, x, y, node, kind, icon, active, target, name, label } in visible" :key="key"
    :transform="'translate(' + x + ' ' + y + ')'" :class="[kind, { active }]" role="button" tabindex="0"
    :aria-pressed="active" :aria-label="name" :data-node-id="node.id" :data-target-id="target.id")
    title {{ name }}
    use(:href="'#' + prefix + icon")
    text.label(v-if="label" :transform="'translate(0 40) scale(' + 1 / scale + ')'" y="13" text-anchor="middle" :style="{ font }") {{ label }}
</template>
<style scoped>
.terrain { position: absolute; inset: 0; width: 100%; height: 100%; }
.landmark { cursor: pointer; outline: none; color: #e7ded2; }
.landmark:is(.forest, .meadow, .garden, .greenhouse) { color: #9ac891; }
.water { color: #85bde7; }
.landmark:is(.fire, .forge, .site, .sand) { color: #ffba67; }
.marker { fill: var(--marker-bg, #252525); stroke: var(--marker-border, #555); }
.label { fill: #e7e7e7; pointer-events: none; }
.landmark.active { --marker-bg: var(--primary); --marker-border: var(--primary); color: #19130a; }
.landmark.active .label { fill: var(--primary); }
.landmark:focus-visible { --marker-border: white; }
@media (hover: hover) { .landmark:hover { --marker-border: var(--primary); } }
</style>
