<script setup lang="ts">
import { computed, shallowRef, watch, ref } from 'vue';
import { faBoxOpen, faWarehouse, faRightLeft } from '@fortawesome/free-solid-svg-icons';
import AtlasObjectDialog from './AtlasObjectDialog.vue';
import ItemCellContent from '@/components/ItemCellContent.vue';
import ItemArt from '@/components/ItemArt.vue';
import type { AtlasStorage } from '@/hooks/useAtlasStorage';
import type { StorageItem } from '@/services/api/worldStorage';

const { storage } = defineProps<{ storage: AtlasStorage }>();
const { pair, stores, chosen, loading, sending, locked, pending, ownPending, writable, error, receipt, choose, transfer } = storage;
const disabled = computed(() => locked.value || loading.value || !!pending.value || !writable.value);
const columns = computed(() => pair.value ? [
  { bag: true, label: 'Рюкзак', view: pair.value.pack },
  { bag: false, label: 'Склад', view: pair.value.store },
] : []);
const tabs = ref<HTMLElement>();
watch([tabs, chosen], () => {
  const box = tabs.value, current = box?.querySelector?.<HTMLElement>('[aria-pressed=true]');
  if (box && current) box.scrollLeft += current.getBoundingClientRect().left - box.getBoundingClientRect().left + (current.offsetWidth - box.clientWidth) / 2;
}, { flush: 'post' });
const drag = shallowRef<{
  id: number; bag: boolean; item: StorageItem; start: number; x: number; y: number;
  target: HTMLElement; moving: boolean; over: boolean;
}>();
function cancel() { drag.value = undefined; }
watch([pair, disabled], cancel, { flush: 'sync' });
function start(e: PointerEvent, bag: boolean, item: StorageItem) {
  if (disabled.value || e.button !== 0 || !e.isPrimary || drag.value) return cancel();
  const button = e.currentTarget as HTMLElement;
  const target = button.closest('.columns')?.querySelector<HTMLElement>(bag ? '.store' : '.bag');
  if (!target) return;
  button.setPointerCapture(e.pointerId);
  drag.value = { id: e.pointerId, bag, item, start: e.clientX, x: e.clientX, y: e.clientY, target, moving: false, over: false };
}
function move(e: PointerEvent) {
  const d = drag.value;
  if (!d || d.id !== e.pointerId) return;
  const x = e.clientX, y = e.clientY, box = d.target.getBoundingClientRect();
  const over = x >= box.left && x < box.right && y >= box.top && y < box.bottom;
  drag.value = { ...d, x, y, over, moving: d.moving || Math.abs(d.start - x) >= 8 };
}
function end(e: PointerEvent) {
  move(e);
  const d = drag.value;
  cancel();
  if (d?.id === e.pointerId && d.moving && d.over) void transfer(d.bag, d.item);
}
</script>
<template lang="pug">
atlas-object-dialog.atlas-storage-dialog(icon="box" title="Перенос вещей" :locked="locked" @close="storage.close")
  section.stash(aria-label="Перенос предметов" :aria-busy="loading || sending" @pointerdown.capture="!$event.isPrimary && cancel()")
    .warehouses(ref="tabs" v-if="stores.length" role="group" aria-label="Доступные склады")
      button(v-for="h in stores" :key="h.id" type="button" :data-store="h.id" :disabled="locked"
        :title="h.name" :aria-pressed="chosen === h.id" @click="choose(h.id)")
        font-awesome-icon(:icon="h.mini ? faBoxOpen : faWarehouse" aria-hidden="true")
        span {{ h.name.replace(/ · Склад$/, '') }}
        small {{ h.capacity }}
    .columns(v-if="pair")
      section(v-for="col in columns" :key="col.bag ? 'bag' : 'store'" :class="[col.bag ? 'bag' : 'store', { over: drag?.over && drag.moving && drag.bag !== col.bag }]" :aria-label="col.label")
        header
          strong {{ col.label }}
          small {{ col.view.total }}/{{ col.view.storage.capacity }}
        .rows(:key="col.view.storage.id")
          item-cell-content.tile(v-for="i in col.view.items" :key="i.id" as="button" type="button" draggable="false"
            :disabled="disabled" :data-row="i.id" :name="i.name" :description="i.description" :quantity="i.quantity" :icon="i.icon" :code="i.item_code"
            :aria-label="i.name + ', ' + i.quantity + ' шт. ' + (col.bag ? 'На склад' : 'В рюкзак')"
            :class="{ lifting: drag?.moving && drag.item.id === i.id }" @dragstart.prevent
            @pointerdown="start($event, col.bag, i)" @pointermove="move" @pointerup="end" @pointercancel="cancel" @lostpointercapture="cancel"
            @click="$event.detail === 0 && transfer(col.bag, i)")
            template(#info)
              span(v-if="i.instances.length") Прочность · {{ i.instances.map(u => u.durability + '/' + u.max_durability).join(', ') }}
              span(v-if="i.inner_storage_id") Переносится вместе с содержимым
          p.empty(v-if="!col.view.items.length") Пусто
    .status(role="status")
      span(v-if="sending || loading") {{ sending ? 'Переносим…' : 'Загружаем…' }}
      template(v-else-if="pending")
        button.retry(v-if="ownPending && writable" type="button" :disabled="locked" @click="transfer()") Проверить перенос
        span(v-else) Проверьте предыдущую операцию.
      span(v-else-if="error" role="alert") {{ receipt }} {{ error }}
      span(v-else-if="!stores.length") Рядом нет доступных складов.
      span(v-else-if="receipt") {{ receipt }}
      span(v-else-if="!writable") Только просмотр
      span(v-else-if="pair")
        font-awesome-icon(:icon="faRightLeft" aria-hidden="true")
        |  Перетащите стопку в соседнюю колонку
    .ghost(v-if="drag?.moving" aria-hidden="true" :style="{ left: drag.x + 'px', top: drag.y + 'px' }")
      item-art(:code="drag.item.item_code" :icon="drag.item.icon")
      b ×{{ drag.item.quantity }}
</template>
<style scoped>
.stash { display:grid; grid-template-columns:minmax(0,1fr); gap:.6rem; }
.warehouses { display:flex; gap:.45rem; overflow-x:auto; overscroll-behavior-x:contain; padding:2px; }
.warehouses button,.retry { display:flex; align-items:center; flex:none; gap:.45rem; border:1px solid var(--border); background:#ffffff06; border-radius:.6rem; padding:.45rem .6rem; min-height:44px; color:inherit; cursor:pointer; }
.warehouses button[aria-pressed=true], .retry { color:var(--primary); background:#f4841214; border-color:currentColor; }
.warehouses span { max-width:6rem; white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
.columns { display:grid; grid-template-rows:minmax(0,1fr); grid-template-columns: minmax(0,1fr) minmax(0,2fr); gap:6px; height:clamp(10rem,calc(100dvh - 15rem),30rem); }
.columns section { display:grid; min-height:0; grid-template-rows:auto minmax(0,1fr); min-width:0; border-radius:.7rem; background:#0002; }
.columns header { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:.1rem; padding:.4rem .3rem; font-size:.92rem; }
small,.status,.empty { font-size:.79rem; color:var(--text-muted); }
.rows { min-height:0; overflow-y:auto; overscroll-behavior:contain; display:grid; grid-template-columns:minmax(0,1fr); gap:5px; align-content:start; padding:2px; scrollbar-width:thin; }
.store .rows { grid-template-columns:repeat(2,minmax(0,1fr)); }
.stash :deep(.tile) { cursor:grab; color:inherit; background:#ffffff08; border:1px solid var(--border); border-radius:.65rem; padding:.35rem .18rem; min-height:6.25rem; touch-action:pan-y; user-select:none; -webkit-touch-callout:none; }
.stash :deep(.tile *) { pointer-events:none; }
.stash :deep(.tile:focus-visible), .columns .over { outline:2px solid var(--primary); outline-offset:-2px; }
.stash :deep(.lifting) { opacity:.4; }
.empty { grid-column:1/-1; text-align:center; }
.status { min-height:1.55rem; text-align:center; }
.status svg { color:var(--primary); }
.ghost { position:fixed; z-index:9; background:#161713f5; color:var(--primary); border:2px solid currentColor; padding:.4rem; border-radius:.75rem; pointer-events:none; transform:translate(-50%,-90%); display:flex; align-items:center; gap:.2rem; }
.ghost :deep(img) { width:42px; height:42px; }
@media(max-width:390px) {
  .columns header { flex-direction:column; }
  .warehouses button { max-width:calc((100% - .45rem)/2); padding-inline:.45rem; font-size:.84rem; }
  .warehouses span { min-width:0; }
  .stash :deep(.item-picture) { padding-right:.55rem; }
  .stash :deep(.item-info) { width:1.6rem; height:1.6rem; font-size:.9rem; }
}
</style>
