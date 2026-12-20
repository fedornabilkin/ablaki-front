<script setup lang="ts">
import { computed } from 'vue';
import { artwork, landmark, rowHeight, spacing, visibleMarkers, type Marker, type View } from '@/entities/demo/settlement';
import { worldMapIcon } from '@/entities/world/types';
import buildings from './settlement.webp';
import resources from './resources.webp';

const props = defineProps<{ markers: Map<string, Marker>; view: View; selected?: number }>();
const emit = defineEmits<{ choose: [id: number] }>();
function position(marker: Marker) {
  const { x, y, width, height } = props.view;
  return {
    left: (marker.x - x - spacing / 2) * 100 / width + '%', top: (marker.y - y - rowHeight / 2) * 100 / height + '%',
    width: spacing * 100 / width + '%', height: rowHeight * 100 / height + '%',
  };
}
const visible = computed(() => visibleMarkers(props.markers, props.view).map(marker => {
  const index = marker.nodes.findIndex(n => n.id === props.selected);
  const node = marker.nodes[Math.max(0, index)];
  const kind = node && landmark(node);
  const cell = kind && artwork[kind];
  const target = marker.nodes[index + 1] ?? marker.nodes[0];
  return { marker, node, cell, active: index >= 0, target };
}));
</script>
<template lang="pug">
.stone(v-for="{ marker, node, active, target, cell } in visible" :key="marker.x + ':' + marker.y" :style="position(marker)" :class="{ active, vacant: !node, discovered: marker.discovered }")
  button.landmark(v-if="node" :aria-pressed="active" :title="node.label" :data-node-id="node.id" @click="emit('choose',target.id)")
    svg.art(v-if="cell" viewBox="0 0 100 100" aria-hidden="true" focusable="false")
      image(:href="cell[1] >= 4 ? resources : buildings" :x="-cell[0] * 100" :y="-(cell[1] % 4) * 100" width="400" height="400")
    font-awesome-icon.symbol(v-else :icon="worldMapIcon(node)" aria-hidden="true")
    span
      b {{ node.label }}
      small(v-if="marker.nodes.length > 1") ×{{ marker.nodes.length }}
</template>
<style scoped>
.stone { position: absolute; isolation: isolate; }
.stone::before {
  content: ''; position: absolute; inset: 0; z-index: -1;
  background: #100e0d url('./stone.webp') center / 100% 100% no-repeat;
}
.stone.vacant { pointer-events: none; }
.stone.vacant::before { filter: brightness(.73); }
.stone.vacant.discovered::before { filter: brightness(.45); }
.stone.active::before {
  background-image: radial-gradient(ellipse at 50% 51%, #ffbd24bc 0%, #ed980c99 40%, #a9660a61 66%, transparent 76%), url('./stone.webp');
  background-blend-mode: screen, normal;
}
.stone.active::after {
  content: ''; position: absolute; inset: 2% 2% 9%; pointer-events: none;
  border-radius: 8%; box-shadow: inset 0 1px 5px #ffbd5b9e, 0 2px 8px #f6972745;
}
.stone button.landmark, .stone button.landmark:hover:not(:disabled) {
  display: flex; flex-direction: column; justify-content: flex-end; gap: 0; height: 100%; width: 100%;
  padding: 3% 3% 8%; border: 0; background: transparent; color: #fff1d9; text-shadow: 0 1px 2px #100703;
}
.art { height: 78%; min-height: 0; width: auto; max-width: 100%; aspect-ratio: 1; overflow: hidden; filter: drop-shadow(0 4px 3px #100903bd); }
.symbol { height: 58%; font-size: 2rem; color: #ebc389; filter: drop-shadow(0 2px 3px #000a); }
.landmark span {
  display: flex; gap: .25rem; max-width: 100%; justify-content: center; padding: 3px 6px; z-index: 1;
  background: #130f0be8; border-radius: 5px; box-shadow: 0 2px 4px #0e080570;
}
.active .landmark span, .landmark:is(:hover, :focus-visible) span { color: #ffe3a1; box-shadow: 0 0 0 1px #ffb44d; }
.active .art { filter: drop-shadow(0 2px 4px #351708df); }
.landmark b { font-size: .75rem; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; white-space: normal; }
@media (max-width: 30rem) {
  .landmark b { font-size: .6875rem; }
  .landmark span { padding: 2px 4px; }
}
</style>
