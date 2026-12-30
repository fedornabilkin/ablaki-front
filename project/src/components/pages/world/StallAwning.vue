<script setup lang="ts">
import type { Stall } from '@/entities/world/marketStalls';
import { itemArt } from '@/entities/craft/itemArt';
import materials from '@/assets/items/materials.webp';
import goods from '@/assets/items/goods.webp';
import workshop from '@/assets/items/workshop.webp';
import supplies from '@/assets/items/supplies.webp';
import { computed } from 'vue';
const props = defineProps<{ stall: Stall }>();
const emblem = computed(() => {
  const index = [...itemArt.keys()].indexOf(props.stall.icon);
  return { src: [materials, workshop, goods, supplies][Math.floor(index / 16)],
    box: [index % 4, Math.floor(index % 16 / 4), 1, 1].join(' ') };
});
</script>
<template lang="pug">
g(pointer-events="none" aria-hidden="true" :data-category="stall.code")
  path(d="M-43 -32 L-22 -56 H25 L45 -32 V-24 H-43Z" :fill="stall.roof" stroke="#49270f" stroke-width="2")
  path(d="M-31 -32 L-15 -56 H-9 L-20 -32 V-24 H-31Z M20 -32 L11 -56 H17 L31 -32 V-24 H20Z" fill="#fff6ce" opacity=".69")
  path(d="M-43 -32 H45 M-22 -56 H25" stroke="#ffe19f" stroke-width="2")
  circle(cy="-36" r="15" fill="#39200f" stroke="#f5c26b" stroke-width="2")
  svg(x="-13" y="-49" width="26" height="26" :viewBox="emblem.box" overflow="hidden")
    image(:href="emblem.src" width="4" height="4")
</template>
