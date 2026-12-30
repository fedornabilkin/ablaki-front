<script setup lang="ts">
import ItemCellContent from '@/components/ItemCellContent.vue';
import type { Template } from '@/services/api/simpleWorld';
import { formatDuration } from '@/entities/world/duration';
import WorldCredits from './WorldCredits.vue';
import WorldObjectArt from './WorldObjectArt.vue';
import { templateArt } from '@/entities/world/mapArt';

defineProps<{
  item: Template; reason: string; disabled: boolean; ready: boolean; preview?: boolean; selected?: boolean;
}>();
const emit = defineEmits<{ choose: [] }>();
function icon(item: Template) { return ({ PLOT: 'seedling', BED: 'seedling', CHEST: 'box', PLACE: 'cube', ROOM: 'house' } as Record<string, string>)[item.kind ?? ''] ?? 'house'; }
</script>
<template lang="pug">
.build-tile-wrap.catalog-tile-wrap
  item-cell-content.build-tile.catalog-tile(
    as="button" :name="item.name" :description="item.description" type="button"
    :class="{ unavailable: item.compatible === false, shortage: item.compatible !== false && item.available !== true, ready, selected }"
    :disabled="disabled || item.available !== true || item.compatible === false"
    :aria-pressed="preview ? selected : undefined" :title="reason" @click="emit('choose')"
  )
    template(#art)
      world-object-art(:sprite="templateArt(item.map_kind)" :icon="icon(item)")
    template(#info)
      p {{ reason }}
      p {{ item.material_summary || 'Материалы не нужны' }}
      p(v-if="item.builder_elixir_used") Время с учётом одного эликсира из рюкзака.
      p Трудоёмкость: {{ formatDuration(item.build_seconds) }} реального времени работы. Владелец работает бесплатно. Помощникам выделяется отдельный бюджет.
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
.build-costs { min-width: 0; max-width: 100%; display: flex; align-items: center; flex-wrap: wrap; gap: .3rem .6rem; color: var(--text-muted); font-size: .75rem; }
.build-duration svg { margin-right: .2rem; }
.build-costs .world-credits { white-space: normal; overflow-wrap: anywhere; min-width: 0; }
:deep(.build-tile.ready) .availability { color: #7dfbd0; }
:deep(.build-tile.shortage) .availability { color: #ff9a94; }
</style>
