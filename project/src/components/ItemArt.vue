<script setup lang="ts">
import { computed } from 'vue';
import { itemArt } from '@/entities/craft/itemArt';
const props = defineProps<{ code?: string; icon?: string }>();
const tile = computed(() => itemArt.get(props.code ?? ''));
</script>
<template lang="pug">
span.item-art(v-if="tile" :class="'art-' + tile.sheet" :style="{ backgroundPosition: tile.position }" aria-hidden="true")
font-awesome-icon(v-else :icon="icon || 'cube'" aria-hidden="true")
</template>
<style scoped>
.item-art { display:inline-block; width:min(100%,var(--art-size,3rem)); aspect-ratio:1; flex:none; background-size:400% 400%; background-repeat:no-repeat; }
.art-materials { background-image:url('@/assets/items/materials.webp'); }
.art-workshop { background-image:url('@/assets/items/workshop.webp'); }
.art-goods { background-image:url('@/assets/items/goods.webp'); }
.art-supplies { background-image:url('@/assets/items/supplies.webp'); }
</style>
