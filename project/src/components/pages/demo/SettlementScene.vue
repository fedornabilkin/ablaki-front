<script lang="ts">
let nextScene = 0;
</script>
<script setup lang="ts">
import { computed, ref } from 'vue';
import type { MapPoint } from '@/entities/world/coordinates';
import type { BoardProps } from './SettlementBoard.vue';
import type { Modifiers } from '../world/mapView';
import { diamond, landmark, plotAt, plotCenter, plotPaths, settlementIcon, spacing, visibleMarkers, type Marker, type PlotGrid, type View } from '@/entities/demo/settlement';

const props = defineProps<{ markers: Map<string, Marker>; view: View; scale: number; selected?: number; grid?: PlotGrid; selection?: MapPoint[]; board?: BoardProps; outline?: MapPoint[] }>();
const emit = defineEmits<{ choose: [id: number, event?: Modifiers]; plot: [point: MapPoint, event?: Modifiers] }>();
const prefix = `settlement-${++nextScene}-`;
const focused = ref<number>();

// Keep SVG coordinates small on sparse maps without moving every marker on each pan.
const frame = computed(() => ({ x: props.view.x % 1024, y: props.view.y % 1024 }));
const offset = computed(() => ({ x: props.view.x - frame.value.x, y: props.view.y - frame.value.y }));
const paths = computed(() => props.grid && plotPaths(props.grid, props.view, offset.value));
const selectedPath = computed(() => {
  const grid = props.grid;
  if (!grid) return;
  return props.selection?.map(p => {
    const { x, y } = plotCenter(grid, p);
    return `M${x - offset.value.x} ${y - offset.value.y}${diamond}`;
  }).join('');
});
function polygon(points: MapPoint[]) {
  const grid = props.grid;
  if (!grid) return '';
  return points.map(p => {
    const { x, y } = plotCenter(grid, { x: p.x - .5, y: p.y - .5 });
    return `${x - offset.value.x},${y - offset.value.y}`;
  }).join(' ');
}
const footprints = computed(() => props.board?.map.items.filter(n => n.status !== 'archived' && n.footprint?.length));
const equipment = computed(() => new Map(props.board?.map.equipment_cells?.map(p => [`${p.x},${p.y}`, p])));
const annotations = computed(() => {
  const board = props.board;
  if (!board || !paths.value) return [];
  return paths.value.cells.map(({ cell, x, y, state }) => {
    const key = `${cell.x},${cell.y}`, item = equipment.value.get(key);
    const icon = item ? item.icon || 'cube' : state === 'closed' && board.canExploreCell(cell) ? 'compass' : '';
    const price = !item && state === 'discovered' && props.scale >= .5 ? board.cellPrice(cell) : '';
    const label = item?.name || (price ? price + ' Cr' : '');
    return { key, x, y, icon, label };
  }).filter(a => a.icon || a.label);
});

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
  const x = marker.x - offset.value.x, y = marker.y - offset.value.y;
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
  if (!button) {
    if (!props.grid || 'key' in e) return;
    const matrix = (e.currentTarget as SVGSVGElement).getScreenCTM();
    if (!matrix) return;
    const local = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const point = plotAt(props.grid, { x: local.x + offset.value.x, y: local.y + offset.value.y });
    if (point) {
      if (e.shiftKey || e.ctrlKey || e.metaKey) emit('plot', point, e);
      else emit('plot', point);
    }
    return;
  }
  if ('key' in e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (e.repeat) return;
  }
  if (e.shiftKey || e.ctrlKey || e.metaKey) emit('choose', Number(button.dataset.targetId), e);
  else emit('choose', Number(button.dataset.targetId));
}
function landmarkAction(event: MouseEvent | DragEvent) {
  const id = (event.target as Element).closest<SVGGElement>('.landmark')?.dataset.nodeId;
  const node = id && props.board?.map.items.find(n => n.id === Number(id));
  if (!node) return;
  if ('dataTransfer' in event) props.board?.dropSeed(event, node);
  else props.board?.openNode(node);
}
function focus(e: FocusEvent) {
  const button = e.target as SVGGElement;
  if (button.matches('.landmark:focus-visible')) focused.value = Number(button.dataset.nodeId);
}
</script>
<template lang="pug">
svg.terrain(v-if="view.width && view.height" :viewBox="[frame.x, frame.y, view.width, view.height].join(' ')" preserveAspectRatio="none"
  role="group" tabindex="-1" aria-label="Участки и объекты на карте" @click="activate" @keydown="activate" @dblclick="landmarkAction" @dragover.prevent @drop.prevent="landmarkAction" @focusin="focus" @focusout="focused = undefined")
  defs
    g(v-for="icon in icons" :key="icon" :id="prefix + icon")
      path(:d="diamond" fill="transparent")
      circle.marker(cy="-7" r="32" vector-effect="non-scaling-stroke")
      font-awesome-icon(:icon="icon" x="-17" y="-24" width="34" height="34" aria-hidden="true")
  g.plots(v-if="paths" aria-hidden="true")
    path.closed(v-if="paths.closed" :d="paths.closed")
    path.edges(v-if="paths.edges" :d="paths.edges")
    path.open(v-if="paths.open" :d="paths.open")
    path.discovered(v-if="paths.discovered" :d="paths.discovered")
    polygon.footprint(v-for="child in footprints" :key="child.id" :points="polygon(child.footprint || [])")
    path.selected(v-if="selectedPath" :d="selectedPath")
    g.annotation(v-for="a in annotations" :key="a.key" :transform="'translate(' + a.x + ' ' + a.y + ')'")
      font-awesome-icon(v-if="a.icon" :icon="a.icon" x="-14" y="-14" width="28" height="28")
      text.label(v-if="a.label" :y="a.icon ? 34 : 5" text-anchor="middle" :style="{ font }") {{ a.label.slice(0, 13) }}
  g.landmark(v-for="{ key, x, y, node, kind, icon, active, target, name, label } in visible" :key="key"
    :transform="'translate(' + x + ' ' + y + ')'" :class="[kind, { active }]" role="button" tabindex="0"
    :aria-pressed="active" :aria-label="name" :data-node-id="node.id" :data-target-id="target.id")
    title {{ name }}
    use(:href="'#' + prefix + icon")
    template(v-if="board")
      circle.here(v-if="board.locationId ? board.locationId === node.id : node.is_here" cx="-25" cy="-27" r="6")
      font-awesome-icon.status-icon(v-if="node.type === 'BED' && !node.details.unlocked || node.status === 'constructing' || node.details.is_lodging || node.type === 'PLOT' && node.owned_by_me" :icon="node.type === 'BED' && !node.details.unlocked ? 'lock' : node.status === 'constructing' ? 'hammer' : node.details.is_lodging ? 'bed' : 'flag'" x="20" y="-33" width="18" height="18")
      text.population(v-if="scale >= .8 && (board.presence?.[node.id] ?? node.presence_count)" x="39" y="6" :style="{ font }") {{ board.presence?.[node.id] ?? node.presence_count }}
    text.label(v-if="label" :transform="'translate(0 27) scale(' + 1 / scale + ')'" y="13" text-anchor="middle" :style="{ font }") {{ label }}
  polygon.range(v-if="outline?.length" :points="polygon(outline)")
</template>
<style scoped>
.terrain { position: absolute; inset: 0; width: 100%; height: 100%; }
.plots path { cursor: pointer; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.plots .closed { fill: #181819; }
.plots .edges { fill: none; stroke: var(--plot-closed); stroke-dasharray: 4 5; pointer-events: none; }
.plots .open { fill: #2b2118; stroke: var(--plot-open); }
.plots .discovered { fill: #142a29; stroke: var(--plot-discovered); }
.plots .selected { fill: #ff800012; stroke: var(--primary); stroke-width: 2; pointer-events: none; }
.annotation, .here, .status-icon, .footprint, .range { pointer-events: none; }
.annotation { color: var(--plot-discovered); }
.here { fill: #74d9a1; stroke: #222; stroke-width: 2; }
.status-icon { color: #ffac4e; }
.range, .footprint { stroke: #ffa64d; fill: #ff800024; vector-effect: non-scaling-stroke; }
.range { stroke-width: 2; stroke-dasharray: 6 3; }
.landmark { cursor: pointer; outline: none; color: #e7ded2; }
.landmark:is(.forest, .meadow, .garden, .greenhouse) { color: #9ac891; }
.water { color: #85bde7; }
.landmark:is(.fire, .forge, .site, .sand) { color: #ffba67; }
.marker { fill: var(--marker-bg, #252525); stroke: var(--marker-border, #555); }
.label, .population { fill: #e7e7e7; paint-order: stroke; stroke: #191716; stroke-width: 3px; stroke-linejoin: round; pointer-events: none; }
.landmark.active { --marker-bg: var(--primary); --marker-border: var(--primary); color: #19130a; }
.landmark.active .label { fill: var(--primary); }
.landmark:focus-visible { --marker-border: white; }
@media (hover: hover) { .landmark:hover { --marker-border: var(--primary); } }
</style>
