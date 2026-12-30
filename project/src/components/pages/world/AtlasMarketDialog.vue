<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useColumnDrag } from '@/hooks/useColumnDrag';
import { useMarketTrade } from '@/hooks/useMarketTrade';
import { formatExactCredits as cr } from '@/entities/world/credits';
import type { MarketItem } from '@/services/api/worldMarket';
import ItemCellContent from '@/components/ItemCellContent.vue';
import ItemArt from '@/components/ItemArt.vue';
import AtlasObjectDialog from './AtlasObjectDialog.vue';
import WorldTravelNotice from './WorldTravelNotice.vue';
import WorldCountdown from './WorldCountdown.vue';
import WorldHelpHint from './WorldHelpHint.vue';
import WorldCredits from './WorldCredits.vue';

const props = defineProps<{ nodeId: number; owner: number; session: number; isHere: boolean; position?: number; writable: boolean; wallet?: string }>();
const emit = defineEmits<{ close: [] }>();
const { state, choice, quantity, quote, maximum, busy, pending, loading, error, notice, locked,
  previous, atMarket, canConfirm, canRetry, choose, back, confirm, load } = useMarketTrade(props);
const buy = computed(() => choice.value?.side === 'buy');
const title = computed(() => !choice.value ? 'Рынок' : buy.value ? 'Покупка' : 'Продажа');
const columns = computed(() => [
  { bag: true, name: 'Рюкзак', verb: 'Продать', side: 'sell' as const, left: state.value?.sellRemaining },
  { bag: false, name: 'Рынок', verb: 'Купить', side: 'buy' as const, left: state.value?.buyRemaining },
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
watch(choice, value => {
  if (value) {
    origin = document.activeElement as HTMLElement;
    offer.value?.focus();
  } else if (origin?.isConnected) origin.focus({ preventScroll: true });
}, { flush: 'post' });
function step(delta: number) {
  quantity.value = String(Math.max(1, Math.min(maximum.value, (Number(quantity.value) || 0) + delta)));
}
</script>
<template lang="pug">
atlas-object-dialog.atlas-market-dialog(icon="store" :title="title" :locked="busy" @close="choice ? back() : emit('close')")
  template(#heading-extra)
    world-help-hint(v-if="!choice" label="Как торговать")
      p Перетащите товар в другую колонку или коснитесь карточки. Выберите количество и подтвердите сумму.
      p В рюкзаке показано только свободное сырьё, которое рынок принимает. Лимиты на сегодня показаны в расчёте сделки.
      p(v-if="state?.nextDelivery") До рейса со складов · #[world-countdown(:until="state.nextDelivery")]
    span.purse(v-if="wallet") #[world-credits(exact live :identity="owner" :value="wallet")] Cr
  .stash
    section.offer(v-if="choice" ref="offer" tabindex="-1" :aria-label="title")
      .offer-item
        item-art(:code="choice.item.item_code" :icon="choice.item.icon")
        div
          strong {{ choice.item.name }}
          small {{ cr(choice.item[choice.side]) }} Cr за шт. · до {{ maximum }} шт.
      .counter
        button(type="button" aria-label="Уменьшить количество" :disabled="busy || Number(quantity) <= 1" @click="step(-1)") −
        input(v-model="quantity" aria-label="Количество" inputmode="numeric" autocomplete="off" :aria-invalid="!quote" :disabled="busy" @focus="($event.target as HTMLInputElement).select()")
        button(type="button" aria-label="Увеличить количество" :disabled="busy || Number(quantity) >= maximum" @click="step(1)") +
        button(type="button" :disabled="busy" @click="quantity = String(maximum)") Макс.
      template(v-if="quote")
        small Доступно сделок сегодня · {{ buy ? state?.buyRemaining : state?.sellRemaining }}
        .line(v-for="line in quote.lines" :key="line.name")
          span {{ line.name }}
          span {{ line.deduct ? '−' : '' }}{{ cr(line.amount) }} Cr
        .total.line(aria-live="polite")
          span {{ buy ? 'Спишется' : 'Поступит' }}
          strong(:class="{ income: !buy }") {{ buy ? '−' : '+' }}{{ cr(quote.total) }} Cr
        p.problem(v-if="quote.blocked" role="alert") {{ quote.blocked }}
      p.problem(v-else role="alert") Введите целое число от 1 до {{ maximum }}.
      p(v-if="!atMarket") Для сделки дойдите до рынка.
      p(v-else-if="!writable") Только просмотр
      .actions
        button(type="button" :disabled="busy" @click="back") Отмена
        button.confirm(type="button" :disabled="!canConfirm" @click="confirm()")
          font-awesome-icon(v-if="busy" icon="spinner" spin)
          | {{ buy ? 'Купить' : 'Продать' }}
    template(v-else)
      world-travel-notice(v-if="!atMarket && writable && state" :node-id="nodeId" :session="session" message="Для сделки дойдите до рынка.")
      p(v-else-if="!writable") Только просмотр
      p.status(v-if="notice" role="status") {{ notice }}
      p.problem(v-if="error" role="alert") {{ error }}
      .recovery(v-if="pending && !loading")
        p(role="alert") Ответ не получен. Проверим результат и завершим сделку, если она ещё не прошла.
        strong(v-if="previous") {{ previous }}
        button.confirm(type="button" :disabled="!canRetry" @click="confirm(true)") {{ busy ? 'Проверяем…' : 'Проверить и завершить' }}
      button.retry(v-if="!state && !loading" type="button" @click="load()") Обновить рынок
    .columns(v-show="!choice && !pending && (state || loading)" :aria-busy="loading")
      section(v-for="col in columns" :key="col.side" :class="[col.bag ? 'bag' : 'store', { over: drag?.over && drag.moving && drag.bag !== col.bag }]" :aria-label="col.name")
        header
          strong {{ col.name }}
          small(v-if="state" :title="col.verb + ' · осталось сделок сегодня'") {{ col.verb }}
        .rows(v-if="state")
          item-cell-content.tile(v-for="item in state[col.side]" as="button" type="button" draggable="false"
            :key="item.inventoryId" :data-row="item.inventoryId" :name="item.name" :icon="item.icon" :description="item.description"
            :code="item.item_code" :quantity="item.quantity" :disabled="locked" :class="{ lifting: drag?.moving && drag.item === item }"
            :aria-label="col.verb + ' · ' + item.name + ', ' + item.quantity + ' шт., ' + cr(item[col.side]) + ' Cr за штуку'"
            @dragstart.prevent @pointerdown="dragged = false; start($event, col.bag, item)" @pointermove="move" @pointerup="release"
            @pointercancel="cancel" @lostpointercapture="cancel" @click="tap($event, col.bag, item)")
            span.price {{ cr(item[col.side]) }} Cr
          p.empty(v-if="!state[col.side].length") {{ col.bag ? 'Нет сырья для продажи' : 'Товаров пока нет' }}
      .loading(v-if="loading" role="status")
        font-awesome-icon(icon="spinner" spin)
        | Обновляем рынок…
    .ghost(v-if="drag?.moving" aria-hidden="true" :style="{ left: drag.x + 'px', top: drag.y + 'px' }")
      item-art(:code="drag.item.item_code" :icon="drag.item.icon")
      b {{ drag.bag ? 'Продать' : 'Купить' }}
</template>
<style scoped src="./transferColumns.css"></style>
<style scoped>
.stash,.offer,.recovery { display:grid; min-width:0; gap:.65rem; }
.stash { grid-template-columns:minmax(0,1fr); }
.offer:focus { outline:none; }
.purse { margin-left:auto; min-width:0; overflow:auto; font-size:.9rem; color:var(--primary); }
.stash p { margin:0; font-size:.88rem; }
.stash :deep(.tile) { display:grid; gap:.25rem; width:100%; }
.price { font-size:.77rem; font-weight:600; color:var(--primary); overflow-wrap:anywhere; }
.store header { align-items:flex-start; }
.offer-item,.line,.counter,.actions,.loading { display:flex; gap:.55rem; align-items:center; }
.offer-item :deep(img),.offer-item :deep(svg) { height:3.3rem; width:3.3rem; flex:none; object-fit:contain; }
.offer-item strong { overflow-wrap:anywhere; }
.offer-item small { display:block; margin-top:.25rem; }
.offer button,.retry,.confirm,.counter input { min-width:44px; min-height:44px; padding:.4rem .75rem; border:1px solid var(--border); border-radius:.65rem; background:#ffffff09; color:inherit; font:inherit; cursor:pointer; }
.counter input { text-align:center; width:0; flex:1; cursor:text; font-weight:700; }
.actions button { flex:1; }
.actions .confirm,.recovery .confirm { background:var(--primary); color:#111; border:0; font-weight:700; }
button:disabled { opacity:.5; cursor:default; }
.line { justify-content:space-between; font-size:.9rem; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.total { padding:.75rem 0; font-size:1.05rem; font-weight:600; border-top:1px solid var(--border); }
.total strong { color:var(--primary); }
.total strong.income,.status { color:#77dfac; }
.problem { color:#ffbb80; }
.loading { position:absolute; inset:0; background:#111e; justify-content:center; }
@media(prefers-reduced-motion:reduce) { .stash :deep(.fa-spin) { animation:none; } }
</style>
