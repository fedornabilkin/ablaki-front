<script setup lang="ts">
import { computed } from 'vue';
import { landmark, spacing, visibleMarkers, type Marker, type View } from '@/entities/demo/settlement';
import { worldMapIcon } from '@/entities/world/types';
import DemoScenery from './DemoScenery.vue';

const props = defineProps<{ markers: Marker[]; view: View; selected?: number }>();
const emit = defineEmits<{ choose: [id: number] }>();
function pinStyle(marker: Marker) {
  const { x, y, width, height } = props.view;
  return {
    left: (marker.x - x) * 100 / width + '%', top: (marker.y - y) * 100 / height + '%',
    width: (spacing - 8) * 100 / width + '%', height: (spacing - 10) * 100 / height + '%',
  };
}
const visible = computed(() => visibleMarkers(props.markers, props.view).map(marker => {
  const index = marker.nodes.findIndex(n => n.id === props.selected);
  const node = marker.nodes[Math.max(0, index)];
  return { marker, node, active: index >= 0, target: marker.nodes[(index + 1) % marker.nodes.length].id };
}));
const groves = [[73,116], [262,139], [460,118], [873,174], [72,349], [286,474], [674,386], [830,550], [124,568]];
</script>
<template lang="pug">
svg.terrain(v-if="view.width && view.height" :viewBox="[view.x,view.y,view.width,view.height].join(' ')" aria-hidden="true" focusable="false")
  demo-scenery
  defs
    g#forest-grove
      use(href="#demo-pine" transform="translate(-32 6) scale(.8)")
      use(href="#demo-pine" transform="translate(2 -12) scale(1.13)")
      use(href="#demo-pine" transform="translate(29 22) scale(.9)")
      use(href="#demo-pine" transform="translate(-8 33)")
    pattern#settlement-woods(patternUnits="userSpaceOnUse" width="936" height="624")
      rect(width="936" height="624" fill="#4a5939")
      path(d="M0 302Q236 388 412 212T936 302V487Q719 402 491 533T0 487Z" fill="#536440")
      path(d="M122 59Q237 108 493 65T784 228Q710 369 488 289T136 367Q32 295 122 59Z" fill="#60673e")
      rect(width="936" height="624" fill="url(#demo-grass)")
      defs
        path#village-river(d="M633 0C622 126 550 146 631 307S644 498 633 624" fill="none")
        path#village-road(d="M0 158C140 169 213 96 320 147S437 240 578 190Q700 140 936 158M154 0C150 130 187 224 275 282S203 468 163 494Q158 530 154 624M0 471Q73 483 184 450T414 439T636 499T936 471" fill="none")
      use(href="#village-river" stroke="#293d30" stroke-width="59")
      use(href="#village-river" stroke="#428588" stroke-width="45")
      use(href="#village-river" stroke="#80c2b9" stroke-dasharray="14 27 34 61" stroke-width="3" opacity=".8")
      use(href="#village-road" stroke="#a88a5b" stroke-width="26")
      use(href="#village-road" stroke="#d3b484" stroke-dasharray="15 18 37" stroke-width="3")
      g(v-for="bridge in ['translate(595 184) rotate(-17)', 'translate(653 498) rotate(-5)']" :key="bridge" :transform="bridge")
        rect(x="-43" y="-19" width="86" height="40" fill="#533c2a")
        rect(v-for="i in 8" :key="i" :x="-51+i*10" y="-16" width="8" height="34" fill="#c18d53")
      use(v-for="[x,y] in groves" :key="x" href="#forest-grove" :x="x" :y="y")
      use(href="#demo-rock" transform="translate(755 432) scale(.54)")
      use(href="#demo-rock" transform="translate(431 558) scale(.4)")
    g#place-cabin
      use(href="#demo-cabin" transform="scale(.68)")
    g#place-town
      use(href="#demo-cabin" transform="translate(30 -16) scale(.53)")
      use(href="#demo-cabin" transform="translate(-19 0) scale(.68)")
      use(href="#demo-flag" transform="translate(20 -35) scale(.8)")
    g#place-camp
      use(href="#demo-pine" transform="translate(-30 -10) scale(.94)")
      path(d="M-47-5L-9-67 31-73 59-16 26 0Z" fill="#a4572c" stroke="#4b3628" stroke-width="3")
      path(d="M-47-5L-9-67 26 0Z" fill="#ffc676")
      path(d="M-26-3L-9-55 2-1Z" fill="#41291f")
      path(d="M-10-66L31-73M11-68L43-8M-5-66L31-4" stroke="#e69543" stroke-width="4")
      use(href="#demo-torch" transform="translate(-49 -7) scale(.6)")
    g#place-site
      path(d="M-63-22L0-46 61-20 1 4Z" fill="#493420" stroke="#ffcf83" stroke-width="3" stroke-dasharray="9 5")
      use(href="#demo-flag" transform="translate(-7 -12) scale(.86)")
    g#place-square
      path(d="M-64-18L-9-46 65-19 6 6Z" fill="#bab392" stroke="#66624d" stroke-width="5")
      ellipse(cy="-20" rx="33" ry="12" fill="#448aa0" stroke="#e5d4ae" stroke-width="6")
      path(d="M-9-23L-6-53H6L10-23Z" fill="#e1ceb5")
      ellipse(cy="-51" rx="16" ry="6" fill="#98dbe3" stroke="#ead5ad" stroke-width="4")
      use(href="#demo-flag" transform="translate(-40 -20) scale(.81)")
    g#place-goods
      use(href="#demo-crate" x="-14" y="-2")
      use(href="#demo-crate" x="16" y="-5")
      use(href="#demo-crate" y="-32")
    g#place-market
      path(d="M-36-14V-55H36V-14" stroke="#442818" stroke-width="6" fill="none")
      path(d="M-42-32H42V-4H-42Z" fill="#b7743c" stroke="#502f22" stroke-width="4")
      path(d="M-49-49L-30-76H32L49-49V-41H-49Z" fill="#e36b2e" stroke="#78311f" stroke-width="3")
      path(d="M-34-41V-49L-21-76H-9L-17-49V-41ZM-6-41V-76H6V-41ZM17-41V-49L9-76H21L34-49V-41Z" fill="#ffe1a0")
      use(href="#demo-crate" x="34" y="0")
      circle(v-for="i in 4" :key="i" :cx="-41+i*12" cy="-34" r="6" :fill="i%2 ? '#fbb33c' : '#93cc52'")
    g#place-garden
      path(d="M-58-5L-38-62H46L59-5Z" fill="#6d4129" stroke="#cb995a" stroke-width="5")
      g(v-for="row in 3" :key="row" :transform="'translate(0 '+(-70+row*19)+')'")
        path(d="M-39 1H43" stroke="#a57648" stroke-width="5")
        path(v-for="i in 4" :key="i" :transform="'translate('+(-54+i*22)+' 0)'" d="M0 0Q-16-2-11-13Q-4-12 0-5Q3-16 12-15Q13-3 0 0Z" fill="#a1cf51" stroke="#4f702e" stroke-width="2")
    g#place-hills
      use(href="#demo-rock" transform="translate(-14 -11) scale(1.05)")
      use(href="#demo-rock" transform="translate(27 -3) scale(.77)")
    g#place-mine
      use(href="#place-hills")
      path(d="M-23-1V-36H19V-1" fill="#291c19" stroke="#ab763e" stroke-width="7")
      use(href="#demo-ore" transform="translate(29 -7) scale(.81)")
    g#place-warehouse
      use(href="#demo-cabin" transform="translate(-9 -3) scale(.65)")
      use(href="#place-goods" transform="translate(29 1) scale(.8)")
    g#place-forge
      use(href="#place-cabin")
      use(href="#demo-torch" transform="translate(33 -9) scale(1.1)")
  rect(:x="view.x" :y="view.y" :width="view.width" :height="view.height" fill="url(#settlement-woods)")
  g(v-for="{ marker, node, active } in visible" :key="node.id" :transform="'translate('+marker.x+' '+(marker.y+21)+')'")
    ellipse(cy="-11" rx="72" ry="29" fill="#42492d" opacity=".88")
    ellipse(cy="-10" rx="63" ry="22" fill="#827346" :stroke="active ? '#ffb452' : '#756944'" stroke-width="3")
    use(:href="'#place-'+landmark(node)")
    use(v-if="node.owned_by_me" href="#demo-flag" transform="translate(43 -13) scale(.58)")
button.pin.landmark(v-for="{ marker, node, active, target } in visible" :key="node.id" :style="pinStyle(marker)" :aria-pressed="active" :class="{ active }" :title="node.label" @click="emit('choose',target)")
  span
    font-awesome-icon(:icon="worldMapIcon(node)" aria-hidden="true")
    b {{ node.label }}
    small(v-if="marker.nodes.length > 1") ×{{ marker.nodes.length }}
</template>
<style scoped>
.terrain { position:absolute; inset:0; width:100%; height:100%; }
button.pin.landmark { align-items: flex-end; }
button.pin.landmark span { max-width: 100%; padding: 5px 8px; min-height: 32px; justify-content: center; }
.landmark b { font-size: .75rem; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; white-space: normal; }
@media (max-width: 30rem) {
  .landmark b { font-size: .6875rem; }
  button.pin.landmark span { padding: 3px 4px; min-height: 26px; }
}
</style>
