<script setup lang="ts">
import { sheets } from '@/entities/world/artSheets';
import type { Sprite } from '@/entities/world/mapArt';
defineProps<{ sprite?: Sprite; icon: string }>();
</script>
<template lang="pug">
svg.object-art(v-if="sprite" :viewBox="sprite.box" overflow="hidden" aria-hidden="true")
  image(:href="sheets[sprite.sheet]" width="1254" height="1254")
font-awesome-icon(v-else :icon="icon" aria-hidden="true")
</template>
<style scoped>
.object-art { width:min(100%,3.4rem); height:3.25rem; }
</style>
