<script lang="ts">
let nextScene = 0;
</script>
<script setup lang="ts">
import { computed, ref } from 'vue';
import { artwork, landmark, rowHeight, spacing, visibleMarkers, type Marker, type View } from '@/entities/demo/settlement';
import { worldMapIcon } from '@/entities/world/types';
import buildings from './settlement.webp';
import resources from './resources.webp';
import earth from './earth.webp';

const props = defineProps<{ markers: Map<string, Marker>; view: View; scale: number; selected?: number }>();
const emit = defineEmits<{ choose: [id: number] }>();
const prefix = `settlement-${++nextScene}-`;
const focused = ref<number>();
const soil = {
  ground: '#b5783838', forest: '#334711e8', meadow: '#868c23d6', water: '#253e47cf',
  stone: '#69676acc', sand: '#d29f59cc', clay: '#a94826bb',
};

// Shift by whole soil repeats so SVG coordinates stay small even on very sparse maps.
const tileWidth = 1728, tileHeight = 1056;
const frame = computed(() => ({
  x: props.view.x % tileWidth, y: props.view.y % tileHeight, width: props.view.width, height: props.view.height,
}));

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
  return { text: name + suffix, width: Math.ceil(width(name)) + 12 };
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
    tint: kind && kind in soil ? kind : 'ground',
    name: node.label + suffix,
    label: show ? caption(node.label, suffix) : null,
  };
}));
// Crop the two-unit gutter inside the paint server. Unlike a clipped <use>, a
// patterned rectangle keeps the full atlas out of the marker's focus bounds.
const patterns = computed(() => Array.from(new Set(visible.value.map(m => m.kind))).flatMap(kind => {
  if (!kind) return [];
  const [col, row] = artwork[kind];
  return [{ kind, image: row >= 4 ? resources : buildings, box: [col * 100 + 2, row % 4 * 100 + 2, 96, 96].join(' ') }];
}));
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
svg.terrain(v-if="view.width && view.height" :viewBox="[frame.x, frame.y, frame.width, frame.height].join(' ')" preserveAspectRatio="none"
  role="group" tabindex="-1" aria-label="Объекты на карте" @click="activate" @keydown="activate" @focusin="focus" @focusout="focused = undefined")
  defs
    pattern(:id="prefix + 'soil'" patternUnits="userSpaceOnUse" :width="tileWidth" :height="tileHeight")
      image(:id="prefix + 'patch'" :href="earth" x="-1" y="-1" width="866" height="530" preserveAspectRatio="none")
      use(:href="'#' + prefix + 'patch'" transform="translate(1728 0) scale(-1 1)")
      use(:href="'#' + prefix + 'patch'" transform="translate(0 1056) scale(1 -1)")
      use(:href="'#' + prefix + 'patch'" transform="translate(1728 1056) scale(-1 -1)")
    radialGradient(v-for="(color, tint) in soil" :key="tint" :id="prefix + tint + '-shade'")
      stop(offset="0" stop-color="#160c08" stop-opacity=".85")
      stop(offset=".32" stop-color="#241507" stop-opacity=".63")
      stop(offset=".52" :stop-color="color" stop-opacity=".55")
      stop(offset="1" :stop-color="color" stop-opacity="0")
    pattern(v-for="{ kind, image, box } in patterns" :key="kind" :id="prefix + kind" viewBox="0 0 116 140" width="1" height="1")
      svg(x="1" width="114" height="114" :viewBox="box" overflow="hidden")
        image(:href="image" width="400" height="400")
  rect.soil(v-bind="frame" :fill="'url(#' + prefix + 'soil)'")
  g.shadows(aria-hidden="true")
    ellipse(v-for="item in visible" :key="item.key" :cx="item.x" :cy="item.y + 18" rx="118" ry="66" :fill="'url(#' + prefix + item.tint + '-shade)'")
  g.landmark(v-for="{ key, x, y, node, kind, active, target, name, label } in visible" :key="key"
    :transform="'translate(' + x + ' ' + y + ')'" :class="[kind, { active }]" role="button" tabindex="0"
    :aria-pressed="active" :aria-label="name" :data-node-id="node.id" :data-target-id="target.id")
    title {{ name }}
    ellipse.ring(v-if="active" cy="17" rx="53" ry="26")
    rect.art(:x="-spacing / 2" :y="-rowHeight" :width="spacing" :height="rowHeight * 2" :fill="kind ? 'url(#' + prefix + kind + ')' : 'transparent'")
    font-awesome-icon.symbol(v-if="!kind" :icon="worldMapIcon(node)" x="-32" y="-45" width="64" height="64" aria-hidden="true")
    g.label(v-if="label" :transform="'translate(0 44) scale(' + 1 / scale + ')'")
      rect(:x="-label.width / 2" :width="label.width" height="19" rx="5")
      text(y="14" text-anchor="middle" :style="{ font }") {{ label.text }}
</template>
<style scoped>
.terrain { position: absolute; inset: 0; width: 100%; height: 100%; }
.soil { filter: saturate(.56) brightness(.83); }
.soil, .shadows, .landmark > :not(.art) { pointer-events: none; }
.landmark { cursor: pointer; outline: none; }
.ring { fill: #fa9b2038; stroke: #ffc55c; stroke-width: 2; vector-effect: non-scaling-stroke; filter: drop-shadow(0 0 6px #ff9605); }
@media (hover: hover) { .landmark:hover .art { filter: brightness(1.16); } }
.landmark:focus-visible .art { stroke: #ffc55c; stroke-dasharray: 4 3; vector-effect: non-scaling-stroke; }
.symbol { width: 64px; height: 64px; color: #ebc389; }
.label rect { fill: #160f09bd; }
.label text { fill: #fff3dc; }
.landmark:is(.active, :hover, :focus-visible) .label rect { fill: #251307ed; stroke: #ffb44d; }
.landmark:is(.active, :hover, :focus-visible) .label text { fill: #ffe3a1; }
</style>
