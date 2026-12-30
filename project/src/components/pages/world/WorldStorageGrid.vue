<script setup lang="ts">
import AppPopover from '@/components/AppPopover.vue';
import WorldObjectArt from './WorldObjectArt.vue';
import { objectArt } from '@/entities/world/mapArt';
import WorldSlotGrid from './WorldSlotGrid.vue';
import ItemCellContent from '@/components/ItemCellContent.vue';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import { computed, ref, watch } from 'vue';

import type { StorageView } from '@/services/api/worldStorage';
import { storageCells, type StorageMapContext } from '@/entities/world/storageInteraction';
import { nodeIcons } from '@/entities/world/types';
const props = defineProps<{ view: StorageView; context?: StorageMapContext | null; selected: number | null; blocked: boolean; dragging?: number | null; target?: string | null; destinations: number[] }>();
const emit = defineEmits<{ choose: [position: number]; down: [event: PointerEvent, position: number]; move: [event: PointerEvent]; up: [event: PointerEvent]; cancel: [] }>();
const page = ref(1);
const count = computed(() => Math.max(props.view.storage.capacity, ...props.view.items.map(item => item.position)));
const pages = computed(() => Math.max(1, Math.ceil(count.value / 100)));
const cells = computed(() => storageCells(props.view, page.value, props.context));
watch(() => props.view.storage.id, () => { page.value = 1; });
watch(pages, value => { page.value = Math.min(page.value, value); });
const exposure: Record<string, string> = { outdoor: 'На улице', covered: 'Под навесом', indoor: 'В помещении', carried: 'В рюкзаке' };
</script>
<template lang="pug">
.storage-grid-panel
  world-slot-grid.storage-grid(:label="view.storage.name")
    app-popover(v-for="cell in cells" :key="cell.position" trigger="manual" placement="bottom" :show="Boolean(cell.item && cell.item.id === selected && !dragging && $slots['selected-item'])" width="22rem")
      template(#trigger)
        item-cell-content.storage-cell(
          as="button" :code="cell.item?.item_code" :hide-info="!cell.item && !cell.object"
          :icon="cell.item?.icon || (cell.object ? nodeIcons[cell.object.type] : cell.purchase ? 'bag-shopping' : cell.available ? undefined : 'lock')"
          :quantity="cell.item?.quantity" :marker="cell.object ? undefined : cell.position"
          :description="cell.item?.description" :name="cell.item?.name || cell.object?.label || (cell.purchase ? 'К покупке' : cell.available ? undefined : 'Закрыто')"
          type="button" :data-storage="view.storage.id" :data-position="cell.position"
          :data-drop="(cell.available && destinations.includes(cell.position)) ? 'true' : undefined"
          :class="{ selected: cell.item?.id === selected, locked: !cell.available, purchase: cell.purchase, occupied: !!cell.object, destination: (cell.available && destinations.includes(cell.position)), dragging: dragging === cell.item?.id, 'drop-target': target === `${view.storage.id}:${cell.position}` }"
          :disabled="blocked || (!cell.item && (!cell.available || !!cell.object))"
          :aria-pressed="Boolean(cell.item && selected === cell.item.id)"
          :aria-label="`${cell.item ? cell.item.name + ', ' + cell.item.quantity + ' шт.' : cell.object?.label || 'Пустое место'}, ячейка ${cell.position}. ${cell.object ? 'Недоступно для размещения' : cell.purchase ? 'К покупке' : cell.available ? 'Доступна' : 'Закрыта'}`"
          @click="emit('choose', cell.position)" @pointerdown="emit('down', $event, cell.position)"
          @pointermove="emit('move', $event)" @pointerup="emit('up', $event)"
          @pointercancel="emit('cancel')" @lostpointercapture="emit('cancel')"
        )
          template(v-if="!cell.item && cell.object" #art)
            world-object-art(:sprite="objectArt(cell.object)" :icon="nodeIcons[cell.object.type]")
          template(#info)
            p Ячейка {{ cell.position }} · {{ view.storage.name }}
            p(v-for="unit in cell.item?.instances" :key="unit.id") Прочность {{ unit.durability }}/{{ unit.max_durability }}
          strong.cell-price(v-if="cell.price === '0.0000'") Входит в стоимость участка
          strong.cell-price(v-else-if="cell.price !== null") #[world-credits(:value="cell.price" exact)]
          small.cell-state(v-if="cell.known !== undefined && cell.known < 25") Исследовано {{ cell.known }} из 25
          small.cell-state(v-if="(cell.known === undefined || cell.known === 25) && (!cell.available || cell.exposure)") {{ cell.object ? 'Недоступно для размещения' : cell.purchase ? `${cell.point?.x}, ${cell.point?.y}` : !cell.available ? (cell.item ? 'Можно забрать' : 'Недоступно') : cell.exposure ? exposure[cell.exposure] : 'В наличии' }}
      slot(v-if="cell.item && cell.item.id === selected && !dragging" name="selected-item")
    slot(v-if="page === pages" name="after-cells")
  router-link(v-if="context && cells.some(cell => cell.purchase)" :to="`/world/nodes/${context.map.node_id}#map`") Купить ячейки на карте
  nav.cell-pages(v-if="pages > 1" aria-label="Страницы ячеек")
    button(type="button" :disabled="page <= 1 || blocked" @click="page--") ← Назад
    span {{ page }} / {{ pages }}
    button(type="button" :disabled="page >= pages || blocked" @click="page++") Далее →
</template>
<style scoped>
:deep(.storage-cell) { display: flex; flex-direction: column; gap: .4rem; min-height: 7.5rem; min-width: 0; width: 100%; padding: .65rem; border: 1px solid var(--border); border-radius: .6rem; background: var(--bg-base); color: var(--text); text-align: left; cursor: pointer; touch-action: none; user-select: none; }
.cell-state { font-size: .8125rem; margin-top: auto; color: var(--text-muted); }
:deep(.storage-cell.selected) { border-color: var(--primary); box-shadow: inset 0 0 0 1px var(--primary); background: var(--primary-soft); }:deep(.storage-cell.destination) { border-style: dashed; border-color: var(--primary); background: color-mix(in srgb, var(--primary) 5%, var(--bg-base)); }
:deep(.storage-cell.occupied:disabled) { opacity: 1; cursor: default; }:deep(.storage-cell.occupied) .cell-state { color: var(--text-muted); }
:deep(.storage-cell.purchase:disabled) { border-style: dashed; opacity: 1; }.cell-price { color: var(--primary); font-size: .85rem; }
:deep(.storage-cell.drop-target) { outline: 3px solid var(--primary); background: var(--primary-soft); }:deep(.storage-cell.dragging) { opacity: .45; }:deep(.storage-cell.locked) { background: var(--bg-surface); border-style: solid; }:deep(.storage-cell:focus-visible) { outline: 2px solid var(--primary); }:deep(.storage-cell:disabled) { cursor: default; opacity: .6; }
.cell-pages { display: flex; align-items: center; justify-content: space-between; gap: .5rem; margin-top: .5rem; }.cell-pages button { min-height: 2.75rem; padding: .4rem; color: var(--text); background: var(--bg-surface); border: 1px solid var(--border); border-radius: .3rem; }
@media(pointer: coarse) { :deep(.storage-cell) { touch-action: pan-y; } }
</style>
