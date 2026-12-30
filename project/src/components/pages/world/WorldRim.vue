<script lang="ts">
let nextRim = 0;
</script>
<script setup lang="ts">
import { shallowRef } from 'vue';
import type { AtlasSpace } from '@/entities/world/atlasSpace';
import type { MapPoint } from '@/entities/world/coordinates';
import type { View } from '@/entities/world/mapScene';
import { rimEncounter, worldRim } from '@/entities/world/worldRim';

const prefix = 'world-rim-' + ++nextRim;
const rim = shallowRef<ReturnType<typeof worldRim>>();
const encounter = rimEncounter();
const eyes = shallowRef<MapPoint>();
function hide() { eyes.value = undefined; }
function draw(space: AtlasSpace, view: View, scale: number, moved: boolean) {
  const edge = rim.value = worldRim(space, view, scale);
  const show = encounter(edge?.clearance ?? -Infinity, moved);
  if (!edge || edge.clearance < -8) { hide(); return; }
  if (show && !document.hidden && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    // Keep the gaze in the same screen corner as the camera approaches the seam.
    // The existing clip path masks it entirely outside the dark area.
    eyes.value = { x: (edge.watchPoint.x - view.x) * scale, y: (edge.watchPoint.y - view.y) * scale };
  }
}
defineExpose({ draw });
</script>
<template lang="pug">
svg.world-rim(v-if="rim" :viewBox="'0 0 ' + rim.width + ' ' + rim.height" preserveAspectRatio="none" aria-hidden="true" focusable="false")
  defs
    clipPath(:id="prefix + '-void'")
      path(:d="rim.darkness" clip-rule="evenodd")
    radialGradient(:id="prefix + '-ember'")
      stop(offset="0" stop-color="#ff3416" stop-opacity=".58")
      stop(offset="1" stop-color="#bd1009" stop-opacity="0")
    linearGradient(:id="prefix + '-iris'" x2="0" y2="1")
      stop(stop-color="#ab0e0c")
      stop(offset=".55" stop-color="#ff4923")
      stop(offset="1" stop-color="#ffbd5b")
  path(:d="rim.darkness" fill-rule="evenodd" fill="#030408")
  g(:clip-path="'url(#' + prefix + '-void)'")
    path.haze(:d="rim.outline")
    path.halo(:d="rim.outline")
    g(v-if="eyes" :transform="'translate(' + eyes.x + ' ' + eyes.y + ')'")
      g.gaze(@animationend.self="hide")
        g(v-for="side in [-1, 1]" :key="side" :transform="'scale(' + side + ' 1)'")
          ellipse(cx="21" rx="32" ry="19" :fill="'url(#' + prefix + '-ember)'")
          path(d="M6 4 Q17 -2 36 -7 C32 7 19 11 6 4" :fill="'url(#' + prefix + '-iris)'")
          path(d="M21 -4 Q16 1 21 9 Q25 2 21 -4" fill="#100307")
          circle(cx="25" cy="0" r="1.25" fill="#fff5bf")
  path.ridge(:d="rim.outline")
  path.seam(:d="rim.outline")
</template>
<style scoped>
.world-rim { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.haze, .halo, .ridge, .seam { fill: none; stroke-linejoin: round; }
.haze { stroke: #151929; stroke-width: 46; opacity: .48; }
.halo { stroke: #31324b; stroke-width: 18; opacity: .54; }
.ridge { stroke: #625e83; stroke-width: 6; }
.seam { stroke: #e6deff; stroke-width: 1.8; }
.gaze { transform-origin: 0 0; animation: stare 3.8s ease-in-out both; }
@keyframes stare {
  0%, 100% { opacity: 0; transform: scaleY(.02); }
  21% { opacity: .88; transform: scaleY(.75); }
  38%, 55%, 68% { opacity: 1; transform: scaleY(1); }
  59% { opacity: .5; transform: scaleY(.08); }
  81% { opacity: .86; transform: scaleY(.78); }
}
@media (prefers-reduced-motion: reduce) { .gaze { animation: none; display: none; } }
</style>
