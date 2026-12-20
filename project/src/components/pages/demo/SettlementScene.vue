<script setup lang="ts">
import { computed } from 'vue';
import { artwork, landmark, rowHeight, spacing, visibleMarkers, type Marker, type View } from '@/entities/demo/settlement';
import { worldMapIcon } from '@/entities/world/types';
import buildings from './settlement.webp';
import resources from './resources.webp';
import earth from './earth.webp';

const props = defineProps<{ markers: Map<string, Marker>; view: View; selected?: number }>();
const emit = defineEmits<{ choose: [id: number] }>();
// Both 4×4 atlases have a two-unit gutter on each side of a 100-unit cell.
// CSS background positions are relative to the difference in image and box sizes.
const offset = (index: number) => (index * 100 + 2) * 100 / (400 - 96) + '%';
function sprite([column, row]: readonly [number, number]) {
  return {
    backgroundImage: `url("${row >= 4 ? resources : buildings}")`,
    backgroundPosition: offset(column) + ' ' + offset(row % 4),
  };
}
function position(marker: Marker) {
  const { x, y, width, height } = props.view;
  return {
    left: (marker.x - x - spacing / 2) * 100 / width + '%', top: (marker.y - y - rowHeight) * 100 / height + '%',
    width: spacing * 100 / width + '%', height: 2 * rowHeight * 100 / height + '%',
  };
}
const visible = computed(() => visibleMarkers(props.markers, props.view).map(marker => {
  const index = marker.nodes.findIndex(n => n.id === props.selected);
  const node = marker.nodes[Math.max(0, index)];
  const kind = landmark(node);
  const art = kind && sprite(artwork[kind]);
  const target = marker.nodes[index + 1] ?? marker.nodes[0];
  return { marker, node, kind, art, active: index >= 0, target };
}));
</script>
<template lang="pug">
svg.terrain(v-if="view.width && view.height" :viewBox="[view.x,view.y,view.width,view.height].join(' ')" preserveAspectRatio="none" aria-hidden="true" focusable="false")
  defs
    pattern#settlement-soil(patternUnits="userSpaceOnUse" width="1728" height="1056")
      image#soil-patch(:href="earth" x="-1" y="-1" width="866" height="530" preserveAspectRatio="none")
      use(href="#soil-patch" transform="translate(1728 0) scale(-1 1)")
      use(href="#soil-patch" transform="translate(0 1056) scale(1 -1)")
      use(href="#soil-patch" transform="translate(1728 1056) scale(-1 -1)")
  rect(v-bind="view" fill="url(#settlement-soil)")
button.landmark(v-for="{ marker, node, active, target, art, kind } in visible" :key="marker.x + ':' + marker.y" :style="position(marker)" :class="[kind, { active }]" :aria-pressed="active" :title="node.label" :aria-label="marker.nodes.length > 1 ? node.label + ' ×' + marker.nodes.length : node.label" :data-node-id="node.id" @click="emit('choose',target.id)")
  i.art(v-if="art" :style="art" aria-hidden="true")
  font-awesome-icon.symbol(v-else :icon="worldMapIcon(node)" aria-hidden="true")
  span
    b {{ node.label }}
    small(v-if="marker.nodes.length > 1") ×{{ marker.nodes.length }}
</template>
<style scoped>
.terrain {
  position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;
  filter: saturate(.56) brightness(.83);
}
button.landmark, button.landmark:hover:not(:disabled) {
  position: absolute; isolation: isolate; display: flex; flex-direction: column; justify-content: flex-start;
  min-height: 0; gap: 0; padding: 0; border: 0; background: transparent; color: #fff3dc;
}
.landmark::before, .landmark::after {
  content: ''; pointer-events: none; position: absolute; z-index: -1; border-radius: 50%;
}
.landmark::before {
  inset: 12% -52% -7%;
  background: radial-gradient(ellipse at 51% 56%, #160c08df 2%, #2415079e 23%, transparent 41%),
    radial-gradient(ellipse, var(--soil, #b5783838) 12%, transparent 70%);
}
.forest { --soil: #334711e8; }
.meadow { --soil: #868c23d6; }
.water { --soil: #253e47cf; }
.stone { --soil: #69676acc; }
.sand { --soil: #d29f59cc; }
.clay { --soil: #a94826bb; }
.landmark::after { inset: 43% 4% 19%; }
.landmark:is(.active, :hover, :focus-visible)::after {
  box-shadow: 0 0 0 1px #ffcf77, 0 0 10px #ff9605a6, inset 0 0 14px #ffa72b70;
}
.landmark.active::after {
  background: #fa9b2038; box-shadow: 0 0 0 2px #ffc55c, 0 0 17px #e68010, inset 0 0 20px #ffad2e9c;
}
.art { height: 82%; aspect-ratio: 1; background-size: calc(40000% / 96) auto; background-repeat: no-repeat; }
.symbol { height: 48%; margin-top: 20%; font-size: 2rem; color: #ebc389; }
.landmark span {
  position: absolute; top: 81%; display: flex; gap: .25rem; max-width: 100%; justify-content: center; padding: 2px 6px; z-index: 1;
  background: #160f09bd; border-radius: 5px; box-shadow: 0 1px 5px #0e08054d;
}
.landmark.active span, .landmark:is(:hover, :focus-visible) span { color: #ffe3a1; background: #251307ed; box-shadow: 0 0 0 1px #ffb44d; }
.landmark b { font-size: .75rem; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.overview .landmark:not(.active, :focus-visible) span, .distant .landmark span { display: none; }
.overview .landmark b { font-size: .6875rem; }
.overview .landmark span { padding: 2px 4px; max-width: 165%; }
.overview .landmark.active { z-index: 1; }
</style>
