<script setup lang="ts">
import ItemArt from '@/components/ItemArt.vue';
defineProps<{ name?: string; code?: string; icon?: string; quantity?: number; marker?: number }>();
</script>
<template lang="pug">
.item-cell-content(:class="{ illustrated: code }")
  .item-cell-top
    item-art(:code="code" :icon="icon")
    strong(v-if="quantity !== undefined") ×{{ quantity }}
    small(v-else-if="marker !== undefined") {{ marker }}
  strong.item-cell-name {{ name }}
  slot
</template>
<style scoped>
.item-cell-content { display: flex; flex-direction: column; gap: .4rem; width: 100%; min-width: 0; }.item-cell-top { display: flex; align-items: center; justify-content: space-between; gap: .3rem; }.item-cell-top svg { color: var(--text-muted); font-size: 1.25rem; flex-shrink: 0; }.item-cell-top strong, .item-cell-top small { font-size: .8125rem; }.item-cell-name { font-size: .875rem; line-height: 1.4; overflow-wrap: anywhere; text-align: left; }
.illustrated .item-cell-top { justify-content:center; position:relative; }
.illustrated .item-cell-name { text-align:center; }
.illustrated .item-cell-top strong { position:absolute; right:-.15rem; bottom:0; color:white; background:#101010db; padding:.1rem .24rem; border-radius:.35rem; }
</style>
