<script setup lang="ts">
import ItemCellContent from '@/components/ItemCellContent.vue';
import ItemArt from '@/components/ItemArt.vue';
import AppDialog from '@/components/AppDialog.vue';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import { worldActionButtonTheme, worldModalTheme } from '@/entities/world/theme';
import { formatCredits } from '@/entities/world/credits';
import { computed, ref, watch } from 'vue';
import { NButton, NInputNumber, NModal } from 'naive-ui';
import type { CraftState, CraftSlot, CraftInput } from '@/services/api/classicCraft';
import { insideRect, INVENTORY_CELLS, slotPurchaseCost } from '@/entities/craft/inventory';
import DiscardDialog from './DiscardDialog.vue';
import CraftSlotGrid from './CraftSlotGrid.vue';
import WorldStorageExpansion from '../world/WorldStorageExpansion.vue';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import type { DemoLayout } from '@/entities/world/demoScreens';
const props = defineProps<{owner?: number; demoLayout?: DemoLayout; state: CraftState; blocked: boolean; slotCommand?: WorldCommandRunner; session?: number; slotRevision?: number; slotWritable?: boolean}>();
const emit = defineEmits<{changed: []; command: [action: 'use' | 'merge', id: number, quantity: number, slotId: number, targetSlotId?: number]; submit: [input: CraftInput]}>();
const items = computed(() => new Map(props.state.items.map(i => [i.id, i])));
const discard = ref<InstanceType<typeof DiscardDialog>>();
const category = ref(0);
const groups = computed(() => props.state.categories.flatMap(group => {
  const sample = props.state.inventory_slots.find(slot => items.value.get(slot.item_id)?.category_id === group.id);
  return sample ? [{ ...group, image: items.value.get(sample.item_id)?.code }] : [];
}));
watch(groups, list => { if (!list.some(g => g.id === category.value)) category.value = 0; });
const active = computed(() => props.state.active_slots ?? 20);
const query = ref('');
function toggleCategory(id: number) { category.value = category.value === id ? 0 : id; }
const filter = computed(() => query.value.trim().toLocaleLowerCase());
const shown = computed(() => Math.min(INVENTORY_CELLS, Math.max(active.value,
  ...props.state.inventory_slots.map((s, i) => s.position ?? i + 1))));
const matches = (slot: CraftSlot) => {
  const item = items.value.get(slot.item_id);
  return (!category.value || item?.category_id === category.value) && (!filter.value || !!item?.name.toLocaleLowerCase().includes(filter.value));
};
const match = computed(() => props.state.inventory_slots.some(matches));
const permanent = computed(() => props.state.permanent_slots ?? 20);
const canExpand = computed(() => permanent.value < INVENTORY_CELLS && !!props.state.backpack_storage_id && !!props.slotCommand);
const allSlots = computed(() => [...props.state.inventory_slots, ...(props.state.containers ?? []).flatMap(c => c.slots)]);
const overflow = computed(() => props.state.inventory_slots.filter((s, index) => (s.position ?? index + 1) > INVENTORY_CELLS && matches(s)));
const selectedId = ref<number | null>(null), chestId = ref<number | null>(null);
const selected = computed(() => allSlots.value.find(s => s.id === selectedId.value));
const chest = computed(() => props.state.containers?.find(c => c.id === chestId.value));
const repair = computed(() => chest.value?.repair);
function repairChest() {
  const current = chest.value, slot = props.state.inventory_slots.find(s => s.id === current?.id);
  if (!props.blocked && current?.repair && !current.repair.reasons.length && slot) emit('submit', {action: 'repair', id: slot.item_id, slot_id: slot.id, quantity: 1});
}
const useQuantity = ref<number | null>(1), moveQuantity = ref<number | null>(1);
watch(() => props.demoLayout, layout => {
  category.value = 0;
  if (layout !== 3 || selectedId.value) return;
  const first = props.state.inventory_slots[0];
  if (!first) return;
  selectedId.value = first.id;
  moveQuantity.value = Math.min(first.quantity, 10000);
  if (items.value.get(first.item_id)?.storage_kind === 'chest') chestId.value = first.id;
}, { immediate:true });
const showBuy = ref(false), buyQuantity = ref<number | null>(1), quotedBase = ref(0), quotedPermanent = ref(20), quotedLinear = ref(false);
const quotedPrice = computed(() => slotPurchaseCost(quotedPermanent.value, 1, quotedBase.value, quotedLinear.value));
const quotedTotal = computed(() => slotPurchaseCost(quotedPermanent.value, Number(buyQuantity.value), quotedBase.value, quotedLinear.value));
const validBuy = computed(() => !props.blocked && Number.isSafeInteger(buyQuantity.value) && Number(buyQuantity.value) >= 1 && Number(buyQuantity.value) <= 50 - permanent.value && Number.isFinite(quotedTotal.value) && quotedTotal.value <= props.state.credit);
function requestBuy() { if (!props.blocked && (props.demoLayout ? props.state.backpack_storage_id && props.slotCommand : props.state.inventory_settings) && permanent.value < 50) { quotedBase.value = props.state.inventory_settings?.slot_price ?? 0; quotedPermanent.value = permanent.value; quotedLinear.value = props.state.slot_pricing === 'linear'; buyQuantity.value = 1; showBuy.value = true; } }
function buy() { if (!validBuy.value) return false; emit('submit', {action: 'buy_slots', id: 0, quantity: buyQuantity.value!, unit_price: quotedPrice.value, total_price: quotedTotal.value}); showBuy.value = false; }
type Destination = {container: number; position: number};
const drag = ref<{slotId: number; pointerId: number; startX: number; startY: number; x: number; y: number; moving: boolean} | null>(null);
const overSlot = ref<Destination | null>(null);
const slotElements = new Map<string, {element: HTMLElement; target: Destination}>();
function slotElement(container: number, position: number, element: unknown) { const key = `${container}:${position}`; if (element) slotElements.set(key, {element: element as HTMLElement, target: {container, position}}); else slotElements.delete(key); }
function canMove(source: CraftSlot, target: Destination) {
  if (props.blocked) return false;
  const container = target.container ? props.state.containers?.find(c => c.id === target.container) : null;
  if (target.container && (!container || container.durability < 1 || items.value.get(source.item_id)?.storage_kind === 'chest')) return false;
  if (target.position < 1 || target.position > (container?.capacity ?? active.value)) return false;
  const rows = container?.slots ?? props.state.inventory_slots;
  const occupied = rows.find((s, index) => (s.position ?? index + 1) === target.position);
  return !occupied || (occupied.id !== source.id && occupied.item_id === source.item_id && occupied.quantity < (items.value.get(source.item_id)?.stack_size ?? 1));
}
function transfer(source: CraftSlot, target: Destination, quantity: number) {
  if (!canMove(source, target) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > Math.min(source.quantity, 10000)) return;
  emit('submit', {action: 'transfer', id: source.item_id, quantity, slot_id: source.id, container_id: target.container, position: target.position});
}
function destination(container: number, position: number) { if (selected.value) transfer(selected.value, {container, position}, Math.min(selected.value.quantity, 10000)); }
function moveSelected(container: number) {
  if (!selected.value) return;
  const count = container ? props.state.containers?.find(c => c.id === container)?.capacity ?? 0 : active.value;
  for (let position = 1; position <= count; position++) if (canMove(selected.value, {container, position})) { transfer(selected.value, {container, position}, Number(moveQuantity.value)); return; }
}
const inBackpack = computed(() => !!selected.value && props.state.inventory_slots.some(s => s.id === selectedId.value));
const movable = computed(() => selected.value && Number.isSafeInteger(moveQuantity.value) && Number(moveQuantity.value) > 0 && Number(moveQuantity.value) <= Math.min(selected.value.quantity, 10000));
let suppressClick = false;
const rarities: Record<string, string> = {common: 'Обычный', uncommon: 'Необычный', rare: 'Редкий', epic: 'Эпический', legendary: 'Легендарный'};
function down(event: PointerEvent, slot: CraftSlot) {
  if (event.button !== 0 || props.blocked || drag.value) return;
  suppressClick = false;
  drag.value = {slotId: slot.id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, moving: false};
  (event.currentTarget as Element).setPointerCapture(event.pointerId);
}
function move(event: PointerEvent) {
  if (!drag.value || drag.value.pointerId !== event.pointerId) return;
  drag.value.x = event.clientX; drag.value.y = event.clientY;
  if (Math.hypot(event.clientX - drag.value.startX, event.clientY - drag.value.startY) > 6) drag.value.moving = true;
  overSlot.value = null;
  const source = allSlots.value.find(s => s.id === drag.value?.slotId);
  if (source && drag.value.moving) for (const {element, target} of slotElements.values()) {
    if (canMove(source, target) && insideRect(drag.value, element.getBoundingClientRect())) { overSlot.value = target; break; }
  }
}
function cancel() { drag.value = null; overSlot.value = null; }
function up(event: PointerEvent) {
  if (!drag.value || drag.value.pointerId !== event.pointerId) return;
  move(event); suppressClick = drag.value.moving;
  const slot = allSlots.value.find(s => s.id === drag.value?.slotId);
  if (slot && overSlot.value) transfer(slot, overSlot.value, Math.min(slot.quantity, 10000));
  cancel();
}
function select(event: MouseEvent, slot: CraftSlot) {
  if (suppressClick && event.detail !== 0) { suppressClick = false; return; }
  selectedId.value = slot.id; useQuantity.value = 1; moveQuantity.value = Math.min(slot.quantity, 10000);
  if (items.value.get(slot.item_id)?.storage_kind === 'chest') chestId.value = slot.id;
}
const usable = computed(() => { const item = selected.value && items.value.get(selected.value.item_id); return inBackpack.value && item?.active && (item.use_xp || item.storage_kind === 'elixir'); });
function use() { const slot = selected.value, qty = useQuantity.value; if (slot && usable.value && !props.blocked && qty && Number.isSafeInteger(qty) && qty > 0 && qty <= Math.min(10000, slot.quantity)) emit('command', 'use', slot.item_id, qty, slot.id); }
watch(() => props.blocked, blocked => { if (blocked) cancel(); });
watch(() => props.state, cancel);
watch([filter, category], () => {
  // A tap on a visible empty slot must never move a filtered-out stack.
  cancel();
  // Keep an open chest available as a destination while searching the backpack.
  if (inBackpack.value && selected.value && !matches(selected.value)) selectedId.value = null;
});
</script>
<template lang="pug">
.craft-inventory(:class="demoLayout ? ['bag', 'bag-' + demoLayout] : []")
  .inventory-scroll
    template(v-if="demoLayout")
      .demo-bag-tools
        .bag-capacity
          strong(aria-hidden="true")
            font-awesome-icon(icon="bag-shopping" aria-hidden="true")
            |  {{ state.slots_used }} / {{ active }}
          progress(:max="active" :value="state.slots_used" :aria-valuetext="'Занято ячеек: ' + state.slots_used + ' из ' + active" :title="'Постоянных мест · ' + permanent" aria-label="Заполнение рюкзака")
        label.bag-search
          font-awesome-icon(icon="search" aria-hidden="true")
          input(v-model="query" type="search" aria-label="Поиск в рюкзаке" placeholder="Найти вещь" maxlength="100")
      .bag-controls(v-if="(demoLayout !== 2 && groups.length) || canExpand")
        nav.quick-groups(v-if="demoLayout !== 2 && groups.length" aria-label="Категории вещей")
          button.demo-tool(v-for="group in groups" :key="group.id" type="button" :title="group.name" :aria-label="group.name" :aria-pressed="category === group.id" @click="toggleCategory(group.id)")
            item-art(:code="group.image")
            span {{ group.name }}
        button.demo-tool.buy-slots(v-if="canExpand" type="button" aria-label="Открыть слоты" title="Купить постоянные слоты" :disabled="blocked" @click="requestBuy")
          font-awesome-icon(icon="plus" aria-hidden="true")
      slot(name="starter")
    .inventory-status(v-else)
      span Активно {{ active }} / 50 · постоянно {{ permanent }}
      n-button(:theme-overrides="worldActionButtonTheme" v-if="permanent < 50" size="small" :disabled="blocked" @click="requestBuy") Открыть слоты
    p.muted(v-if="!demoLayout") Ненужные вещи можно оставить на общественной свалке в Северограде.
    p.muted(v-if="state.slots_expire_at") Временные слоты до {{ new Date(state.slots_expire_at * 1000).toLocaleString('ru-RU') }}
    p.muted(v-if="demoLayout && (filter || category) && !match" role="status") Ничего не найдено
    .compartments(:class="{ grouped: demoLayout === 2 }")
      nav.bag-groups(v-if="demoLayout === 2" aria-label="Категории вещей")
        button(v-for="group in groups" :key="group.id" type="button" :aria-pressed="category === group.id" @click="toggleCategory(group.id)")
          item-art(:code="group.image")
          | {{ group.name }}
      craft-slot-grid(:matches="matches" :slots="state.inventory_slots" :count="demoLayout ? shown : 50" :swipe="!!demoLayout" :active="active" :items="items" :selected="selected" :blocked="blocked" :target="overSlot?.container === 0 ? overSlot.position : undefined" :dragging="drag?.moving ? drag.slotId : undefined" label="Инвентарь" @element="(position, element) => slotElement(0, position, element)" @choose="select" @down="down" @move="move" @up="up" @cancel="cancel" @destination="position => destination(0, position)" @unlock="requestBuy")
    .overflow-items(v-if="overflow.length")
      p Предметы сверх 50 слотов сохранены. Они займут освободившиеся активные слоты.
      item-cell-content.slot-item(
        as="button" :name="items.get(slot.item_id)?.name || 'Предмет'"
        :code="items.get(slot.item_id)?.code" :icon="items.get(slot.item_id)?.icon"
        :quantity="slot.quantity" :description="items.get(slot.item_id)?.description"
        v-for="slot in overflow" :key="slot.id" type="button"
        :aria-label="items.get(slot.item_id)?.name + ': ' + slot.quantity + ' шт.'"
        :class="{matching: selected && selected.id !== slot.id && selected.item_id === slot.item_id}"
        :disabled="blocked" @pointerdown="down($event, slot)" @pointermove="move" @pointerup="up"
        @pointercancel="cancel" @lostpointercapture="cancel" @click="select($event, slot)"
      )
  aside(v-if="owner || selected || chest" :hidden="!selected && !chest && !discard?.recovering" :class="{ 'inventory-details': selected || chest || discard?.recovering }" :aria-label="selected || chest ? 'Описание предмета и сундук' : 'Проверка выброса'")
    discard-dialog(ref="discard" v-if="owner && state.backpack_storage_id" :owner="owner" :session="session ?? 0" :slot="inBackpack ? selected : undefined" :blocked="blocked || !slotWritable" @changed="selectedId = null; emit('changed')")
    section.selected-item(v-if="selected" aria-label="Описание предмета")
      button.demo-tool.dismiss(v-if="demoLayout" type="button" aria-label="Закрыть предмет" @click="selectedId = null; chestId = null")
        font-awesome-icon(icon="times")
      .item-meta
        item-cell-content(
          :code="items.get(selected.item_id)?.code" :icon="items.get(selected.item_id)?.icon"
          :name="items.get(selected.item_id)?.name" :description="items.get(selected.item_id)?.description" :quantity="selected.quantity" :lines="0"
        )
          small {{ rarities[items.get(selected.item_id)?.rarity || 'common'] }}
      p {{ items.get(selected.item_id)?.description }}
      p(v-if="items.get(selected.item_id)?.storage_kind === 'elixir'") +{{ state.inventory_settings?.elixir_slots }} слотов на {{ state.inventory_settings?.elixir_days }} дней
      .use-item(v-if="usable")
        n-input-number(:min="1" :max="Math.min(10000, selected.quantity)" :step="1" :input-props="{type: 'number', inputmode: 'numeric', min: 1, max: Math.min(10000, selected.quantity), step: 1}" v-model:value="useQuantity" :precision="0" :disabled="blocked" aria-label="Количество используемых предметов")
        n-button(:theme-overrides="worldActionButtonTheme" :disabled="blocked || !useQuantity || useQuantity > selected.quantity" @click="use") Использовать
      .use-item(v-if="!inBackpack || (chest && items.get(selected.item_id)?.storage_kind !== 'chest')")
        n-input-number(:min="1" :max="Math.min(10000, selected.quantity)" :step="1" :input-props="{type: 'number', inputmode: 'numeric', min: 1, max: Math.min(10000, selected.quantity), step: 1}" v-model:value="moveQuantity" :precision="0" :disabled="blocked" aria-label="Количество перемещаемых предметов")
        n-button(:theme-overrides="worldActionButtonTheme" v-if="inBackpack && chest" :disabled="blocked || !movable || chest.durability < 1" @click="moveSelected(chest.id)") В сундук
        n-button(:theme-overrides="worldActionButtonTheme" v-else :disabled="blocked || !movable" @click="moveSelected(0)") В инвентарь
    section.chest-panel(v-if="chest" aria-label="Сундук")
      .chest-header
        strong Сундук · {{ chest.slots.length }} / {{ chest.capacity }}
        span.durability(:aria-label="'Прочность: ' + chest.durability + ' из ' + chest.max_durability" title="Прочность сундука")
          font-awesome-icon(icon="shield-halved" aria-hidden="true")
          span.durability-label Прочность
          |  {{ chest.durability }} / {{ chest.max_durability }}
      craft-slot-grid.chest-grid(:swipe="!!demoLayout" :slots="chest.slots" :count="chest.capacity" :active="chest.capacity" :items="items" :selected="selected" :blocked="blocked" :target="overSlot?.container === chest.id ? overSlot.position : undefined" :dragging="drag?.moving ? drag.slotId : undefined" label="Содержимое сундука" @element="(position, element) => slotElement(chest.id, position, element)" @choose="select" @down="down" @move="move" @up="up" @cancel="cancel" @destination="position => destination(chest.id, position)")
      p(v-if="chest.durability === 0") Сундук изношен. Содержимое можно забрать.
      p.mobile-transfer-hint Выберите предмет слева, затем свободный слот сундука — или перетащите его.
      details.repair-details(v-if="repair && repair.restore > 0")
        summary Починить сундук
        p Материалы зависят от повреждения. Полный ремонт стоит половину материалов для создания.
        ul
          li(v-for="material in repair.materials" :key="material.item_id" :class="{missing: material.available === false || material.have < material.quantity}") {{ items.get(material.item_id)?.name }}: {{ material.have }} / {{ material.quantity }}
          li(v-for="tool in repair.tools" :key="tool.item_id" :class="{missing: tool.available === false}")
            | {{ items.get(tool.item_id)?.name }}: прочность {{ tool.durability }} / {{ tool.max_durability }} (−1 за ремонт)
            span(v-if="tool.available === false") · не хватает
          li(v-if="repair.station" :class="{missing: repair.station.available === false}")
            | Станция: {{ repair.station.name }}
            span(v-if="repair.station.durability !== undefined") : прочность {{ repair.station.durability }} / {{ repair.station.max_durability }} (−1 за ремонт)
            span(v-if="repair.station.available === false") · не хватает
        p(v-for="reason in repair.reasons" :key="reason" role="status") {{ reason }}
        n-button(:theme-overrides="worldActionButtonTheme" size="small" :disabled="blocked || !!repair.reasons.length" @click="repairChest") Починить (+{{ repair.restore }})
  .drag-preview(v-if="drag?.moving" :style="{left: drag.x + 12 + 'px', top: drag.y + 12 + 'px'}" aria-hidden="true")
    font-awesome-icon(icon="cube")
  app-dialog(icon="box" v-if="state.backpack_storage_id && slotCommand" v-model:show="showBuy" title="Постоянные слоты" :style="{width: 'min(22rem, 94vw)'}")
    world-storage-expansion(:storage="state.backpack_storage_id" :session="session ?? 0" :revision="slotRevision ?? 0" :writable="slotWritable !== false" :command="slotCommand" :active="showBuy")
  n-modal(v-else :theme-overrides="worldModalTheme" v-model:show="showBuy" preset="dialog" title="Открыть постоянные слоты" positive-text="Купить" negative-text="Отмена" :positive-button-props="{disabled: !validBuy, themeOverrides: worldActionButtonTheme}" :negative-button-props="{themeOverrides: worldActionButtonTheme}" @positive-click="buy")
    p Следующий слот: #[world-credits(:value="quotedPrice")]
    p(v-if="quotedLinear && quotedBase") Каждый следующий слот дороже на #[world-credits(:value="quotedBase")] .
    n-input-number(:min="1" :max="50 - permanent" :step="1" :input-props="{type: 'number', inputmode: 'numeric', min: 1, max: 50 - permanent, step: 1}" v-model:value="buyQuantity" :precision="0" :disabled="blocked" aria-label="Количество покупаемых слотов")
    p Будет списано #[world-credits(:value="Number.isFinite(quotedTotal) ? quotedTotal : '—'")] . Слоты останутся активными постоянно.
</template>
<style scoped>
.craft-inventory { display: grid; grid-template-columns: minmax(0, 760px) minmax(240px, 380px); align-items: start; gap: 1rem; max-width: 100%; }
.inventory-scroll { min-width: 0; }.inventory-status, .chest-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; margin-bottom: .6rem; }
.inventory-details { display: grid; gap: .75rem; min-width: 0; }
.selected-item, .chest-panel { display: grid; gap: .8rem; min-width: 0; padding: .8rem; border-radius: .6rem; border: 1px solid var(--border); background: var(--bg-surface); }
.selected-item p, .chest-panel p { margin: 0; color: var(--text-muted); font-size: .85rem; }.item-meta { width:min(100%,13rem); justify-self:center; text-align:center; }.item-meta small { color:var(--text-muted); }
.durability { display: flex; align-items: center; gap: .3rem; white-space: nowrap; font-variant-numeric: tabular-nums; }
.mobile-transfer-hint { display: none; }.repair-details summary { cursor: pointer; }.repair-details ul { padding-left: 1rem; font-size: .8rem; }.repair-details p { margin: .4rem 0; }
.repair-details .missing { color: #f87171; }
.use-item { display: flex; gap: .5rem; }.use-item > * { min-width: 0; }
.overflow-items { display: flex; flex-wrap: wrap; gap: .5rem; }.overflow-items p { flex-basis: 100%; }.overflow-items .item-card { width: 6rem; }.overflow-items :deep(.slot-item) { min-height: 70px; color: var(--text); background: var(--bg-surface); border: 1px solid var(--border); border-radius: .4rem; touch-action: none; }.overflow-items :deep(.matching) { background: #3b3523; }
.drag-preview { position: fixed; pointer-events: none; z-index: 2000; padding: .7rem; background: #493c29; border-radius: .5rem; color: #f2d39d; }button:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
@media(max-width: 850px) {
  .craft-inventory { grid-template-columns: minmax(0, 1fr); gap: 1rem; }
  .inventory-scroll :deep(.inventory-grid) { max-height: 55dvh; overflow: auto; padding: 3px; }
  .inventory-details { position: static; }
  .chest-panel { order: -1; }.selected-item, .chest-panel { padding: 1rem; gap: .75rem; }
  .durability-label { display: none; }.chest-header { font-size: .75rem; gap: .3rem; margin: 0; }
  .mobile-transfer-hint { display: block; }.chest-panel .mobile-transfer-hint { font-size: .8125rem; }
  .use-item { flex-direction: column; }.inventory-status { font-size: .75rem; }
}
</style>
<style scoped>
.bag { min-width:0; gap:.6rem; }
.demo-bag-tools { display:grid; grid-template-columns: 6rem minmax(0,1fr); align-items:center; gap:.65rem; }
.bag-capacity { display:grid; gap:.2rem; font-variant-numeric:tabular-nums; text-align:center; white-space:nowrap; }
.bag-capacity strong { display:flex; gap:.4rem; align-items:center; justify-content:center; }
.bag-capacity svg { color:var(--ink); }
.bag-capacity progress { width:100%; height:.55rem; accent-color:var(--ink); }
.bag-controls { display:flex; gap:.35rem; align-items:center; margin:.45rem 0 .55rem; min-width:0; }
.quick-groups { display:flex; flex:1; min-width:0; gap:.3rem; overflow-x:auto; scrollbar-width:thin; overscroll-behavior-inline:contain; }
.quick-groups .demo-tool { display:grid; grid-template-columns:var(--art-size); grid-auto-flow:column; grid-auto-columns:max-content; flex:none; align-items:center; justify-content:center; padding:.25rem; gap:.35rem; --art-size:2rem; }
.quick-groups span:not(.item-art) { font-size:.78rem; padding-right:.35rem; white-space:nowrap; }
.buy-slots { margin-left:auto; color:var(--ink); }
@media(max-width:44rem) {
  .quick-groups button > span:not(.item-art) { position:absolute; clip-path:inset(50%); width:1px; height:1px; overflow:hidden; }
}
.bag-search { display:flex; box-sizing:border-box; min-width:0; align-items:center; gap:.65rem; padding:.6rem .8rem; background:var(--card); border:1px solid var(--thin); border-radius:.8rem; height:44px; }
.bag-search svg { color:var(--muted); }
.bag-search input { font:inherit; font-size:1rem; border:0; background:none; color:inherit; width:100%; min-width:0; }
.bag-controls [aria-pressed=true] { border-color:var(--ink); background:var(--wash); }
.bag .inventory-scroll :deep(.inventory-grid),.bag :deep(.inventory-grid) { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,5.55rem),1fr)); gap:.4rem; max-height:40svh; overflow:auto; padding:2px; scrollbar-width:thin; }
.bag :deep(.inventory-cell) { min-height:48px; min-width:0; border-radius:.8rem; }
.bag :deep(.slot-item),.bag :deep(.empty-slot) { min-height:48px; padding:.55rem .27rem; touch-action:pan-y; background:var(--card); border:1px solid var(--thin); border-radius:.8rem; cursor:pointer; }
.bag :deep(.empty-slot) { background:none; border-style:dashed; }
.bag :deep(.slot-item.selected) { background:var(--wash); box-shadow:inset 0 0 0 1px var(--ink); border-color:var(--ink); }
.bag :deep(.item-cell-name) { font-size:.76rem; line-height:1.28; }
.bag :deep(.item-cell-top svg) { color:var(--ink); font-size:1.35rem; }
.bag .inventory-details { gap:.6rem; }
.bag-1:not(:has(.inventory-details)) .inventory-scroll :deep(.inventory-grid) { max-height:clamp(10rem,100svh - 17rem,36rem); }
.bag-1 :deep(.slot-item:not(.selected)) { background:linear-gradient(145deg,#322821,#1e1d1b 65%); }
.bag-1 :deep(.inventory-cell) { min-height:4.85rem; }
.bag-1 :deep(.item-cell-name), .bag-3 :deep(.item-cell-name) { hyphens:auto; }
.bag-2 .inventory-scroll :deep(.slot-item) { touch-action:pan-y; }
.bag .selected-item,.bag .chest-panel { padding:.85rem; background:var(--card); border-radius:1rem; position:relative; }
.bag .item-meta { width:min(100% - 4.5rem,13rem); }
.bag .item-meta svg { color:var(--ink); }
.bag .dismiss { position:absolute; right:.4rem; top:.4rem; }
.bag .use-item { flex-flow:row wrap; }
.bag .use-item > * { flex:1 1 7rem; min-height:42px; }
.compartments.grouped { display:grid; grid-template-columns:min(7.5rem,32%) minmax(0,1fr); gap:.45rem; align-items:start; }
.bag-groups { display:grid; grid-auto-rows:max-content; gap:.35rem; max-height:41svh; overflow:auto; scrollbar-width:thin; }
.bag-groups button { display:grid; align-content:center; justify-items:center; padding:.3rem; min-height:48px; gap:.15rem; grid-template-columns:minmax(0,1fr); overflow-wrap:anywhere; hyphens:auto; font-size:.72rem; color:inherit; border:1px solid var(--thin); background:var(--card); border-radius:.65rem; cursor:pointer; --art-size:1.85rem; }
.bag-groups [aria-pressed=true] { color:var(--ink); background:var(--wash); border-color:var(--edge); }
.bag-2 .inventory-scroll :deep(.inventory-grid) { max-height:41svh; grid-template-columns:repeat(auto-fill,minmax(min(100%,5.35rem),1fr)); }
.bag-3 .inventory-details { order:-1; --art-size:5rem; }
.bag-3 .inventory-scroll :deep(.inventory-grid) { display:flex; max-height:none; gap:.5rem; scroll-snap-type:x proximity; }
.bag-3 .inventory-scroll :deep(.inventory-cell) { flex:0 0 6.65rem; scroll-snap-align:start; min-height:6rem; }
.bag-3 .inventory-scroll :deep(.slot-item) { touch-action:pan-x pan-y; }
.bag-3 .inventory-scroll :deep(.item-cell-top svg) { font-size:1.65rem; }
.bag-3 .selected-item { background:linear-gradient(140deg,var(--wash),var(--card) 90%); padding:1.1rem; }

.bag-3 .item-meta svg { font-size:2rem; }
@media(min-width:851px) { .bag:not(:has(.inventory-details)),.bag.bag-3 { grid-template-columns:minmax(0,1fr); } }
</style>
