<script setup lang="ts">
import { computed, h, onScopeDispose, ref, watch } from 'vue';
import type { MessageReactive } from 'naive-ui';
import { useToasts } from '@/hooks/useToasts';
import AppPopover from '@/components/AppPopover.vue';
import { useColumnDrag } from '@/hooks/useColumnDrag';
import { useMarketBudget, useMarketTrade } from '@/hooks/useMarketTrade';
import { formatExactCredits as cr } from '@/entities/world/credits';
import type { MarketItem } from '@/services/api/worldMarket';
import ItemCellContent from '@/components/ItemCellContent.vue';
import ItemArt from '@/components/ItemArt.vue';
import AtlasObjectDialog from './AtlasObjectDialog.vue';
import WorldTravelNotice from './WorldTravelNotice.vue';
import WorldCountdown from './WorldCountdown.vue';
import WorldHelpHint from './WorldHelpHint.vue';
import WorldCredits from './WorldCredits.vue';

const props = defineProps<{ nodeId: number; owner: number; session: number; isHere: boolean; position?: number;
  direct?: boolean; stall?: import('@/entities/world/marketStalls').Stall; writable: boolean; wallet?: string; revision?: number; budgetMode?: 'header' | 'selected' }>();
const budget = useMarketBudget(props);
const emit = defineEmits<{ close: [] }>();
const messages = useToasts();
let toast: MessageReactive | undefined;
function notify(type: 'success' | 'error' | 'warning', text: string) {
  toast?.destroy();
  toast = messages[type](() => h('span', { role: type === 'success' ? 'status' : 'alert' }, text));
}
onScopeDispose(() => toast?.destroy());
const details = ref(false);
const { state, choice, quantity, quote, maximum, busy, pending, loading, error, locked,
  previous, atMarket, canConfirm, canRetry, choose, back, confirm, load } = useMarketTrade(props, notify);
const buy = computed(() => choice.value?.side === 'buy');
const venue = computed(() => props.direct ? 'Склад бота' : 'Рынок');
const arrival = computed(() => props.direct ? 'Для сделки дойдите до склада.' : 'Для сделки дойдите до рынка.');
const title = computed(() => !choice.value ? venue.value : buy.value ? 'Покупка' : 'Продажа');
const filtered = ref(true);
const rows = (side: 'buy' | 'sell') => (state.value?.[side] ?? []).filter(row =>
  !filtered.value || !props.stall || row.category === props.stall.code);
const columns = computed(() => [
  { bag: true, name: 'Рюкзак', verb: 'Продать', side: 'sell' as const, left: state.value?.sellRemaining },
  { bag: false, name: venue.value, verb: 'Купить', side: 'buy' as const, left: state.value?.buyRemaining },
]);
const { drag, start, move, end, cancel } = useColumnDrag<MarketItem>(locked, choose);
let dragged = false;
function release(e: PointerEvent) {
  dragged = !!drag.value?.moving;
  end(e);
}
function tap(e: MouseEvent, bag: boolean, item: MarketItem) {
  if (!e.detail || !dragged) choose(bag, item);
}
const offer = ref<HTMLElement>();
let origin: HTMLElement | null = null;
watch(quantity, () => { details.value = false; });
watch(choice, value => {
  details.value = false;
  if (value) {
    origin = document.activeElement as HTMLElement;
    offer.value?.focus();
  } else if (origin?.isConnected) origin.focus({ preventScroll: true });
}, { flush: 'post' });
function closeDetails(event: KeyboardEvent) {
  if (!details.value) return;
  event.stopPropagation();
  details.value = false;
}
function step(delta: number) {
  const current = Number(quantity.value);
  quantity.value = String(Math.max(1, Math.min(maximum.value, Number.isSafeInteger(current) ? current + delta : 1)));
}
</script>
<template lang="pug">
atlas-object-dialog.atlas-market-dialog(icon="store" :title="title" :locked="busy" @close="choice ? back() : emit('close')")
  template(#heading-extra)
    world-help-hint(v-if="!choice" label="Как торговать")
      p Перетащите товар в другую колонку или коснитесь карточки. Выберите количество и подтвердите сумму.
      p В рюкзаке показано только свободное сырьё, которое рынок принимает. Остаток сделок на сегодня указан под значком информации рядом с итогом.
      p(v-if="budget && state") Бюджет рынка · {{ cr(budget.budget) }} Cr. В резерве · {{ cr(budget.reserved) }} Cr. На выкуп товаров · {{ cr(state.reserve) }} Cr.
      p(v-if="state?.nextDelivery") До рейса со складов · #[world-countdown(:until="state.nextDelivery")]
    .market-funds(v-if="state && !pending" :title="budget ? 'Доступный бюджет рынка' : 'Бюджет рынка, доступный для выкупа товаров'")
      small {{ budget ? 'Доступный бюджет' : 'На выкуп' }}
      span #[world-credits(exact live :identity="budget ? 'budget' : 'buyback'" :value="budget?.available ?? state.reserve")] Cr
  .stash
    section.offer(v-if="choice" ref="offer" tabindex="-1" :aria-label="title")
      .offer-item
        item-art(:code="choice.item.item_code" :icon="choice.item.icon")
        div
          strong {{ choice.item.name }}
          small {{ cr(choice.item[choice.side]) }} Cr за шт. · до {{ maximum }} шт.
      .counter
        button(type="button" aria-label="Уменьшить количество" :disabled="busy || Number(quantity) <= 1" @click="step(-1)") −
        input(v-model="quantity" aria-label="Количество" inputmode="numeric" size="4" autocomplete="off" :aria-invalid="!quote" :disabled="busy" @focus="($event.target as HTMLInputElement).select()")
        button(type="button" aria-label="Увеличить количество" :disabled="busy || Number(quantity) >= maximum" @click="step(1)") +
        button(type="button" :disabled="busy" @click="quantity = String(maximum)") Макс.
      template(v-if="quote")
        .total(aria-live="polite")
          span {{ buy ? 'Спишется' : 'Поступит' }}
          strong(:class="{ income: !buy }") {{ buy ? '−' : '+' }}{{ cr(quote.total) }} Cr
          app-popover(v-model:show="details" trigger="click" placement="top" width="16rem")
            template(#trigger)
              button.breakdown(type="button" title="Состав суммы" aria-label="Состав суммы"
                :aria-expanded="details" @keydown.esc="closeDetails")
                font-awesome-icon(icon="info-circle" aria-hidden="true")
            .cost-lines(role="group" aria-label="Расчёт сделки")
              .line(v-for="line in quote.lines" :key="line.name")
                span {{ line.name }}
                span {{ line.deduct ? '−' : '' }}{{ cr(line.amount) }} Cr
              small Осталось сделок сегодня · {{ buy ? state?.buyRemaining : state?.sellRemaining }}
        p.problem(v-if="quote.blocked" role="alert") {{ quote.blocked }}
      p.problem(v-else role="alert") Введите целое число от 1 до {{ maximum }}.
      p(v-if="!atMarket") {{ arrival }}
      p(v-else-if="!writable") Только просмотр
      .actions
        button(type="button" :disabled="busy" @click="back") Отмена
        button.confirm(type="button" :disabled="!canConfirm" @click="confirm()")
          font-awesome-icon(v-if="busy" icon="spinner" spin)
          | {{ buy ? 'Купить' : 'Продать' }}
    template(v-else)
      world-travel-notice(v-if="!atMarket && writable && state" :node-id="nodeId" :session="session" :message="arrival")
      p(v-else-if="!writable") Только просмотр
      p.problem(v-if="error" role="alert") {{ error }}
      .recovery(v-if="pending && !loading")
        p(role="alert") Ответ не получен. Проверим результат и завершим сделку, если она ещё не прошла.
        strong(v-if="previous") {{ previous }}
        button.confirm(type="button" :disabled="!canRetry" @click="confirm(true)") {{ busy ? 'Проверяем…' : 'Проверить и завершить' }}
      button.retry(v-if="!state && !loading" type="button" @click="load()") Обновить рынок
    small(v-if="direct && !choice") Самовывоз · без доставки
    button.filter(v-if="stall && !choice && !pending" type="button" :aria-pressed="filtered" @click="filtered = !filtered") {{ stall.name }} · {{ filtered ? 'Показать всё' : 'Фильтр' }}
    .columns(v-show="!choice && !pending && (state || loading)" :aria-busy="loading")
      section(v-for="col in columns" :key="col.side" :class="[col.bag ? 'bag' : 'store', { over: drag?.over && drag.moving && drag.bag !== col.bag }]" :aria-label="col.name")
        header
          strong {{ col.name }}
          small(v-if="state" :title="col.verb + ' · осталось сделок сегодня'") {{ col.verb }}
        .rows(v-if="state")
          item-cell-content.tile(v-for="item in rows(col.side)" as="button" type="button" draggable="false"
            :key="item.inventoryId" :data-row="item.inventoryId" :name="item.name" :icon="item.icon" :description="item.description"
            :code="item.item_code" :quantity="item.quantity" :disabled="locked" :class="{ lifting: drag?.moving && drag.item === item }"
            :aria-label="col.verb + ' · ' + item.name + ', ' + item.quantity + ' шт., ' + cr(item[col.side]) + ' Cr за штуку'"
            @dragstart.prevent @pointerdown="dragged = false; start($event, col.bag, item)" @pointermove="move" @pointerup="release"
            @pointercancel="cancel" @lostpointercapture="cancel" @click="tap($event, col.bag, item)")
            span.price {{ cr(item[col.side]) }} Cr
          p.empty(v-if="!rows(col.side).length") {{ col.bag ? 'Нет сырья для продажи' : 'Товаров пока нет' }}
      .loading(v-if="loading" role="status")
        font-awesome-icon(icon="spinner" spin)
        | Обновляем остатки…
    .ghost(v-if="drag?.moving" aria-hidden="true" :style="{ left: drag.x + 'px', top: drag.y + 'px' }")
      item-art(:code="drag.item.item_code" :icon="drag.item.icon")
      b {{ drag.bag ? 'Продать' : 'Купить' }}
</template>
<style scoped src="./transferColumns.css"></style>
<style scoped>
.stash,.offer,.recovery { display:grid; min-width:0; gap:.65rem; }
.stash { grid-template-columns:minmax(0,1fr); }
.offer:focus { outline:none; }
.filter { padding:.45rem; color:var(--primary); background:transparent; border:0; }
.market-funds { margin-left:auto; min-width:0; max-width:53%; line-height:1.2; text-align:right; font-size:.9rem; color:var(--primary); }
.market-funds small { display:block; font-weight:400; color:var(--text-muted); }
.market-funds > span { display:block; overflow:auto; white-space:nowrap; }
.stash p { margin:0; font-size:.88rem; }
.stash :deep(.tile) { display:grid; gap:.25rem; width:100%; }
.price { font-size:.77rem; font-weight:600; color:var(--primary); overflow-wrap:anywhere; }
.store header { align-items:flex-start; }
.offer-item,.total,.line,.counter,.actions,.loading { display:flex; gap:.55rem; align-items:center; }
.offer-item :deep(img),.offer-item :deep(svg) { height:2.75rem; width:2.75rem; flex:none; object-fit:contain; }
.offer-item strong { overflow-wrap:anywhere; }
.offer-item small { display:block; margin-top:.25rem; }
.offer button,.retry,.confirm,.counter input { min-width:44px; min-height:44px; padding:.4rem .75rem; border:1px solid var(--border); border-radius:.65rem; background:#ffffff09; color:inherit; font:inherit; cursor:pointer; }
.offer { gap:.4rem; }
.counter { justify-content:center; gap:.4rem; }
.counter input { box-sizing:content-box; width:4ch; min-width:0; min-height:42px; padding:0 .55rem; font-size:1rem; font-weight:700; font-variant-numeric:tabular-nums; cursor:text; text-align:center; }
.actions button { flex:1; }
.actions .confirm,.recovery .confirm { background:var(--primary); color:#111; border:0; font-weight:700; }
button:disabled { opacity:.5; cursor:default; }
.line { justify-content:space-between; font-size:.9rem; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.cost-lines { display:grid; gap:.4rem; }
.cost-lines small { padding-top:.4rem; border-top:1px solid var(--border); }
.total { gap:.25rem; border-top:1px solid var(--border); }
.total strong { margin-left:auto; color:var(--primary); text-align:right; font-size:1.25rem; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.total .breakdown { padding:0; border:0; background:none; color:var(--text-muted); font-size:1.15rem; }
.total strong.income { color:#77dfac; }
.problem { color:#ffbb80; }
.loading { position:absolute; inset:0; background:#111e; justify-content:center; }
@media(prefers-reduced-motion:reduce) { .stash :deep(.fa-spin) { animation:none; } }
</style>
