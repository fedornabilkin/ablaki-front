<script setup lang="ts">
import type { Template } from '@/services/api/simpleWorld';
import { formatDuration } from '@/entities/world/duration';
import WorldCredits from './WorldCredits.vue';
import WorldHelpHint from './WorldHelpHint.vue';

defineProps<{
  item: Template; reason: string; disabled: boolean; ready: boolean; preview?: boolean; selected?: boolean;
}>();
const emit = defineEmits<{ choose: [] }>();
function icon(item: Template) { return ({ PLOT: 'seedling', BED: 'seedling', CHEST: 'box', PLACE: 'cube', ROOM: 'house' } as Record<string, string>)[item.kind ?? ''] ?? 'house'; }
</script>
<template lang="pug">
.build-tile-wrap.catalog-tile-wrap
  .tile-information
    world-help-hint(:label="`Описание: ${item.name}`" symbol="i")
      p {{ item.description || item.name }}
      p {{ reason }}
      p {{ item.material_summary || 'Материалы не нужны' }}
      p(v-if="item.builder_elixir_used") Время с учётом одного эликсира из рюкзака.
      p Трудоёмкость: {{ formatDuration(item.build_seconds) }} реального времени работы. Владелец работает бесплатно. Помощникам выделяется отдельный бюджет.
  button.build-tile.catalog-tile(type="button" :class="{ unavailable: item.compatible === false, shortage: item.compatible !== false && item.available !== true, ready, selected }" :disabled="disabled || item.available !== true || item.compatible === false" :aria-pressed="preview ? selected : undefined" :title="reason" @click="emit('choose')")
    font-awesome-icon(:icon="icon(item)" aria-hidden="true")
    strong {{ item.name }}
    .build-costs
      world-credits(v-if="item.economy" :value="item.economy.price_cr" :exact="preview" :cost="!preview")
      span(v-else-if="preview") Цена не указана
      span.build-duration
        font-awesome-icon(icon="clock" aria-hidden="true")
        |  {{ formatDuration(item.build_seconds) }}
      span(v-if="item.builder_elixir_used" title="Будет израсходован один эликсир") 🧪 ×1
    small.availability(v-if="preview") {{ item.available ? 'Доступно' : 'Недоступно' }}
</template>
<style scoped>
.tile-information { position: absolute; right: .1rem; top: .1rem; z-index: 1; }
.build-costs { min-width: 0; max-width: 100%; display: flex; align-items: center; flex-wrap: wrap; gap: .3rem .6rem; color: var(--text-muted); font-size: .75rem; }
.build-duration svg { margin-right: .2rem; }
.build-costs .world-credits { white-space: normal; overflow-wrap: anywhere; min-width: 0; }
.build-tile.ready .availability { color: #7dfbd0; }
.build-tile.shortage .availability { color: #ff9a94; }
</style>
