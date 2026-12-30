<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { faWarehouse } from '@fortawesome/free-solid-svg-icons';
import AtlasObjectDialog from './AtlasObjectDialog.vue';
import ItemCellContent from '@/components/ItemCellContent.vue';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import { useAtlasStorage } from '@/hooks/useAtlasStorage';
import type { MapBounds, WorldMapData } from '@/entities/world/types';
import { transferPlaces } from '@/entities/world/atlasStorage';
import { storageTransfer } from '@/entities/world/storageInteraction';

const props = defineProps<{
  nodeId: number; label: string; revision: number; session: number; writable: boolean;
  command: WorldCommandRunner; map: WorldMapData; bounds?: MapBounds;
}>();
defineEmits<{ close: [] }>();
const { pair, stores, loading, sending, locked, pending, ownPending, canWrite, error, receipt, refresh, transfer } = useAtlasStorage(props);
const fromPack = ref(true), selected = ref<number>(), quantity = ref(1);
const position = ref<number>(), instance = ref<number | null>(null);
const visible = ref(48);
const search = ref(''), grid = ref<HTMLElement>();
const source = computed(() => fromPack.value ? pair.value?.pack : pair.value?.store);
const target = computed(() => fromPack.value ? pair.value?.store : pair.value?.pack);
const placement = computed(() => pair.value?.store.storage.kind === 'placement');
const placing = computed(() => fromPack.value && placement.value);
const context = computed(() => {
  const bounds = props.map.bounds ?? props.bounds;
  return bounds ? { map: props.map, bounds } : undefined;
});
const rows = computed(() => source.value?.items.filter(row => row.name.toLowerCase().includes(search.value.trim().toLowerCase())) ?? []);
const item = computed(() => source.value?.items.find(i => i.id === selected.value));
const places = computed(() => source.value && item.value && target.value
  ? transferPlaces(source.value, item.value, target.value, context.value) : []);
const limit = computed(() => placing.value || instance.value !== null ? 1 : Math.min(item.value?.quantity ?? 1, 10000));
const input = computed(() => source.value && target.value && item.value && position.value &&
  places.value.some(place => place.position === position.value)
  ? storageTransfer(source.value, item.value, target.value, position.value, quantity.value, instance.value, context.value) : null);

watch([pair, fromPack], () => {
  selected.value = undefined;
  search.value = ''; visible.value = 48;
  if (grid.value) grid.value.scrollTop = 0;
}, { flush: 'sync' });
watch(search, () => {
  selected.value = undefined; visible.value = 48;
  if (grid.value) grid.value.scrollTop = 0;
});
watch(selected, () => {
  instance.value = null;
  quantity.value = 1;
  position.value = placing.value ? undefined : places.value[0]?.position;
}, { flush: 'sync' });
watch(instance, () => { quantity.value = 1; });
function choose(id: number) {
  if (locked.value || pending.value) return;
  receipt.value = ''; error.value = '';
  selected.value = selected.value === id ? undefined : id;
}
function move() {
  if (input.value && !pending.value && canWrite.value) void transfer(input.value);
}
function changeStore(event: Event) {
  const id = Number((event.target as HTMLSelectElement).value);
  if (!stores.value.some(row => row.id === id)) return;
  fromPack.value = true;
  refresh(id);
}
</script>
<template lang="pug">
atlas-object-dialog.atlas-storage-dialog(icon="box" :title="'Хранилище · ' + label" :locked="locked" @close="$emit('close')")
  section.stash(aria-label="Перенос предметов" :aria-busy="loading || sending")
    .store-heading(v-if="!loading")
      select(v-if="pair && stores.length > 1" :value="pair?.store.storage.id ?? ''" :disabled="locked" aria-label="Выбрать хранилище" @change="changeStore")
        option(value="" disabled) Выберите хранилище
        option(v-for="h in stores" :key="h.id" :value="h.id") {{ h.name }}
      strong(v-else-if="pair") {{ pair.store.storage.name }}
      strong(v-else-if="stores.length") Выберите хранилище
      span(v-else) {{ error ? 'Хранилище недоступно' : 'Здесь пока нет хранилища' }}
      button.icon(type="button" aria-label="Обновить хранилище" title="Обновить хранилище" :disabled="locked" @click="refresh()")
        font-awesome-icon(icon="rotate" aria-hidden="true")
    p(v-if="loading" role="status") Загружаем вещи…
    .destinations(v-if="!pair && stores.length")
      button(v-for="h in stores" :key="h.id" type="button" :data-store="h.id" @click="refresh(h.id)")
        font-awesome-icon(:icon="h.kind === 'stockpile' ? faWarehouse : 'cube'" aria-hidden="true")
        span {{ h.name }}
        font-awesome-icon(icon="arrow-right" aria-hidden="true")
    template(v-if="pair")
      .sides(role="group" aria-label="Откуда взять предмет")
        button(type="button" :aria-pressed="fromPack" :disabled="locked" @click="fromPack = true")
          font-awesome-icon(icon="bag-shopping" aria-hidden="true")
          span Рюкзак
          small {{ pair.pack.total }}/{{ pair.pack.storage.capacity }}
        button(type="button" :aria-pressed="!fromPack" :disabled="locked" @click="fromPack = false")
          font-awesome-icon(:icon="placement ? 'cube' : faWarehouse" aria-hidden="true")
          span {{ placement ? 'На карте' : 'Склад' }}
          small {{ placement ? pair.store.total : pair.store.total + '/' + pair.store.storage.capacity }}
      input.search(v-if="source && source.items.length > 12" type="search" v-model="search" :disabled="locked" aria-label="Поиск по названию" placeholder="Найти предмет")
      .items(ref="grid" v-if="rows.length")
        item-cell-content.tile(v-for="row in rows.slice(0, visible)" :key="row.id" as="button" type="button" :name="row.name" :code="row.item_code" :icon="row.icon"
          :quantity="row.quantity" :aria-pressed="selected === row.id" :aria-label="row.name + ', ' + row.quantity + ' шт., место ' + row.position"
          :disabled="locked || !!pending || !canWrite" @click="choose(row.id)")
          template(#info)
            p Место №{{ row.position }}
            p(v-for="unit in row.instances" :key="unit.id") Прочность {{ unit.durability }}/{{ unit.max_durability }} · №{{ unit.id }}
        button.more(v-if="rows.length > visible" type="button" @click="visible += 48") Показать ещё
      p(v-else) {{ search ? 'Ничего не найдено' : fromPack ? 'Рюкзак пуст' : placement ? 'На карте нет предметов' : 'Склад пуст' }}
      p(v-if="sending" role="status") Проверяем перенос…
      template(v-else-if="pending")
        p(role="alert") {{ ownPending ? 'Ответ о переносе не получен.' : 'Сначала проверьте предыдущую операцию там, где её начали.' }}
        button.primary(v-if="ownPending && canWrite" type="button" :disabled="locked" @click="transfer()") Проверить результат
      p(v-else-if="!canWrite") Доступен только просмотр
      form.actions(v-else-if="item" @submit.prevent="move")
        .chosen
          strong {{ item.name }} ×{{ item.quantity }}
          button.icon(type="button" aria-label="Снять выбор предмета" :disabled="locked" @click="selected = undefined")
            font-awesome-icon(icon="times" aria-hidden="true")
        p(v-if="!places.length" role="alert") {{ !fromPack ? 'В рюкзаке нет места' : placing ? 'Нет доступной клетки для размещения' : 'На складе нет места для этого предмета' }}
        template(v-else)
          select(v-if="item.instances.length > 1" v-model="instance" aria-label="Экземпляр инструмента" :disabled="locked")
            option(:value="null") Любой свободный
            option(v-for="unit in item.instances" :value="unit.id" :key="unit.id") №{{ unit.id }} · Прочность {{ unit.durability }}/{{ unit.max_durability }}
          select(v-if="placing || places.length > 1" v-model="position" aria-label="Куда положить" :disabled="locked")
            option(v-if="placing" :value="undefined" disabled) Выберите клетку
            option(v-for="place in places" :key="place.position" :value="place.position") {{ place.label }}
          .amount(v-if="limit > 1")
            button(type="button" aria-label="Уменьшить количество" :disabled="locked || quantity <= 1" @click="quantity--") −
            input(v-model.number="quantity" type="number" inputmode="numeric" aria-label="Количество" required min="1" :max="limit" step="1" :disabled="locked")
            button(type="button" aria-label="Увеличить количество" :disabled="locked || quantity >= limit" @click="quantity++") +
            button(type="button" :disabled="locked || quantity === limit" @click="quantity = limit") {{ limit === item.quantity ? 'Все' : 'Макс.' }}
          button.primary(type="submit" :disabled="locked || !input")
            font-awesome-icon(:icon="fromPack ? 'arrow-right' : 'arrow-left'" aria-hidden="true")
            | {{ fromPack ? (placing ? 'Разместить на карте' : 'На склад') : 'В рюкзак' }}{{ input ? ' · ' + input.quantity + ' шт.' : '' }}
    p.receipt(v-if="receipt && !loading" role="status") {{ receipt }}
    p(v-if="error" role="alert") {{ error }}
</template>
<style scoped>
.destinations { display:grid; gap:.4rem; }
.destinations button { display:flex; gap:.65rem; align-items:center; text-align:left; overflow-wrap:anywhere; }
.destinations button svg:first-child { color:var(--primary); }
.destinations button svg:last-child { margin-left:auto; }
.stash, .actions { display:grid; gap:.55rem; min-width:0; grid-template-columns:minmax(0,1fr); font-size:.9rem; }
.store-heading,.sides,.chosen,.amount { display:flex; align-items:center; gap:.4rem; min-width:0; }
.store-heading > :first-child, .chosen strong { flex:1; min-width:0; overflow-wrap:anywhere; }
.stash :is(button,input,select), .items :deep(.tile) { box-sizing:border-box; font:inherit; border:1px solid var(--border); background:var(--bg-surface-2); color:var(--text); border-radius:.6rem; min-height:44px; min-width:0; padding:.45rem; }
.stash :is(input,select) { width:100%; font-size:1rem; text-overflow:ellipsis; }
.stash :is(button,select), .items :deep(.tile) { cursor:pointer; touch-action:manipulation; }
.stash :is(button,select):disabled { opacity:.58; cursor:default; }
.stash :is(button,input,select):focus-visible,.items :deep(.tile:focus-visible) { outline:2px solid var(--primary); outline-offset:-2px; }
.stash button.icon { flex:none; width:44px; }
.stash p { margin:0; overflow-wrap:anywhere; color:var(--text-muted); }
.stash .receipt, .stash [role=alert] { color:var(--primary); }
.sides button { display:flex; flex:1; align-items:center; justify-content:center; flex-wrap:wrap; gap:.3rem; padding:.3rem; font-weight:600; }
.sides small { font-size:.77rem; font-variant-numeric:tabular-nums; }
.sides button[aria-pressed=true], .items :deep(.tile[aria-pressed=true]) { border-color:var(--primary); color:var(--primary); background:var(--primary-soft); }
.items { display:grid; grid-template-columns:repeat(auto-fill,minmax(5.5rem,1fr)); gap:.4rem; align-items:stretch; max-height:min(21rem,43dvh); overflow:auto; overscroll-behavior:contain; }
.more { grid-column:1/-1; }
.items :deep(.tile) { padding:.35rem; display:grid; align-items:start; }
.items :deep(.item-info) { width:36px; height:36px; }
.stash:has(.actions) .items { max-height:clamp(6.6rem,calc(85dvh - 23rem),19rem); }
.actions { border-top:1px solid var(--border); gap:.4rem; }
.amount button { flex:none; min-width:44px; font-size:1.15rem; }
.amount button:last-child { min-width:4rem; font-size:.95rem; }
.amount input { text-align:center; }
.stash button.primary { background:var(--primary); border-color:var(--primary); color:#17120e; font-weight:700; display:flex; justify-content:center; align-items:center; gap:.55rem; }
</style>
