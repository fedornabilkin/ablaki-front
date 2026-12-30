<script setup lang="ts">
import AppPopover from '@/components/AppPopover.vue';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import { worldActionButtonTheme } from '@/entities/world/theme';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { NAlert, NButton, NInputNumber } from 'naive-ui';
import { loadEconomyStorage, previewEconomyStorage, type EconomyStorageState } from '@/services/api/worldEconomyStorage';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import type { WorldQuote } from '@/entities/world/types';
import { worldError } from '@/services/api/world';
import WorldPaymentSources from './WorldPaymentSources.vue';
const props = withDefaults(defineProps<{ storage: number; session: number; revision: number; writable: boolean; command: WorldCommandRunner; cell?: boolean; active?: boolean }>(), { active: true });
const emit = defineEmits<{ changed: [] }>();
const state = ref<EconomyStorageState | null>(null), selected = ref<string | null>(null), quote = ref<WorldQuote | null>(null), loading = ref(false), loadingState = ref(false), error = ref('');
const quantity = ref<number | null>(1), receipt = ref('');
const opened = ref(false), termsChanged = ref('');
const path = computed(() => `/economy/storage/${props.storage}/expand`);
const unresolved = computed(() => props.command.pending.value?.path === path.value);
const buying = computed(() => !props.active || !props.writable || props.command.busy.value || !!props.command.pending.value);
const backpack = computed(() => state.value?.kind === 'backpack' || (!state.value?.kind && state.value?.options[0]?.code.startsWith('backpack-')));
const pack = computed(() => state.value?.options.find(option => option.slots === quantity.value));
watch(quantity, () => { selected.value = null; quote.value = null; });
const blocked = computed(() => loading.value || loadingState.value || buying.value || !state.value?.writable);
let generation = 0, disposed = false;
async function load(requested = 1) {
  const current = ++generation; selected.value = null; quote.value = null; state.value = null; quantity.value = requested; loading.value = false; loadingState.value = true; error.value = '';
  try { const result = await loadEconomyStorage(props.storage); if (current !== generation) return;
    state.value = result;
    if (!pack.value) quantity.value = result.options[0]?.slots ?? 1; }
  catch (cause) { if (current === generation) error.value = worldError(cause); }
  finally { if (current === generation) loadingState.value = false; }
}
// A click authorizes exactly the terms already visible. A changed quote is never submitted.
async function buySlots() {
  const offer = pack.value, before = state.value?.capacity;
  if (blocked.value || receipt.value || !offer || !backpack.value || !before || state.value?.id !== props.storage) return;
  const current = generation, id = props.storage, session = props.session;
  loading.value = true;
  error.value = termsChanged.value = '';
  try {
    const fresh = await previewEconomyStorage(id, offer.code);
    if (current !== generation || disposed || buying.value || offer !== pack.value || !state.value?.writable) return;
    const t = fresh.terms;
    if (t.storage_id !== id || t.code !== offer.code || t.capacity_before !== before || t.capacity_after !== offer.after ||
        t.slots !== offer.slots || t.price_cr !== offer.price || t.payer !== 'personal_wallet' || fresh.expires_at <= fresh.server_time) {
      termsChanged.value = 'Условия изменились. Проверьте новую цену и вместимость перед покупкой.';
      await load(offer.slots);
      return;
    }
    const result = await props.command.submit(path.value, { code: offer.code }, fresh);
    if (disposed || session !== props.session || id !== props.storage || !props.active) return;
    if (result) {
      receipt.value = `Добавлено постоянных мест: ${offer.slots}.`;
      emit('changed');
    } else if (current === generation && !props.command.pending.value) {
      termsChanged.value = props.command.error.value || 'Проверьте актуальные условия покупки.';
      await load(offer.slots);
    }
  } catch (cause) {
    if (current !== generation) return;
    termsChanged.value = worldError(cause);
    await load(offer.slots);
  } finally {
    if (current === generation) loading.value = false;
  }
}
async function checkPurchase() {
  if (!unresolved.value || props.command.busy.value) return;
  const id = props.storage, session = props.session;
  const result = await props.command.retry();
  if (disposed || id !== props.storage || session !== props.session || !props.active) return;
  if (result) {
    receipt.value = 'Покупка подтверждена.';
    emit('changed');
  } else if (!props.command.pending.value) {
    termsChanged.value = props.command.error.value;
    await load();
  }
}
async function choose(code: string) {
  const option = state.value?.options.find(entry => entry.code === code);
  if (backpack.value || blocked.value || !option) return;
  const current = generation; loading.value = true; error.value = ''; receipt.value = ''; selected.value = null; quote.value = null;
  try {
    const result = await previewEconomyStorage(props.storage, code);
    if (current !== generation) return;
    if (result.terms.capacity_after !== option.after || result.terms.slots !== option.slots || result.terms.price_cr !== option.price) {
      error.value = 'Условия расширения изменились. Обновите список перед оплатой.';
      return;
    }
    selected.value = code; quote.value = result;
  }
  catch (cause) { if (current === generation) error.value = worldError(cause); }
  finally { if (current === generation) loading.value = false; }
}
async function confirm() {
  if (!selected.value || !quote.value || blocked.value) return;
  const current = generation, storage = props.storage, session = props.session, code = selected.value, accepted = quote.value; quote.value = null;
  const result = await props.command.submit(`/economy/storage/${props.storage}/expand`, { code }, accepted);
  if (result && !disposed && storage === props.storage && session === props.session) { receipt.value = `Добавлено постоянных мест: ${accepted.terms.slots}.`; emit('changed'); if (current === generation) await load(); }
}
watch(() => [props.storage, props.session, props.revision, props.active], () => {
  generation++;
  loading.value = false;
  error.value = termsChanged.value = '';
  if (props.active) void load();
}, { immediate: true, flush: 'sync' });
watch(() => [props.storage, props.session, props.active], () => { receipt.value = ''; opened.value = false; });
onScopeDispose(() => { disposed = true; generation++; });
</script>
<template lang="pug">
component(v-if="state?.options.length || error || loadingState || receipt || !cell || unresolved" :is="cell ? AppPopover : 'section'" v-bind="cell ? { trigger: 'click', placement: 'bottom', show: opened, width: '22rem' } : {}" @update:show="opened = $event")
  template(v-if="cell" #trigger)
    button.storage-add-cell(type="button" aria-label="Расширить хранилище" title="Добавить постоянные слоты" :disabled="loadingState || !writable || command.busy.value || !!command.pending.value")
      font-awesome-icon(icon="plus" aria-hidden="true")
      span Добавить слоты
  section.storage-expansion(:class="{ 'storage-expansion-popover': cell }" aria-label="Расширение хранилища" :aria-busy="loadingState" @keydown.esc.stop="opened = false")
    button.expansion-close(v-if="cell" type="button" aria-label="Закрыть расширение хранилища" @click="opened = false")
      font-awesome-icon(icon="times" aria-hidden="true")
    strong(v-if="cell") Расширить хранилище
    n-alert(closable v-if="error" type="error") {{ error }}
    n-button(v-if="error" :loading="loadingState" :disabled="loadingState" @click="load()") Повторить загрузку
    p(v-if="loadingState" role="status") Загружаем стоимость слотов…
    p(v-if="termsChanged" role="alert") {{ termsChanged }}
    template(v-if="unresolved && !command.busy.value")
      p(role="alert") Ответ не получен. Проверьте результат этой покупки.
      n-button(:theme-overrides="worldActionButtonTheme" @click="checkPurchase") Проверить результат
    p(v-else-if="state && !state.options.length && !receipt" role="status") Дополнительных слотов нет.
    template(v-else-if="state?.options.length && backpack && !receipt")
      .slot-quantity
        span Слоты {{ state.capacity }} → {{ pack?.after ?? '—' }}
        app-popover(trigger="click" placement="bottom" width="15rem")
          template(#trigger)
            button.slot-help(type="button" aria-label="Как оплачиваются слоты")
              font-awesome-icon(icon="info-circle" aria-hidden="true")
          p Каждый следующий слот дороже. Оплата с личного баланса.
      .slot-quantity
        span Количество
        .slot-stepper
          button(type="button" aria-label="Уменьшить количество" :disabled="blocked || !quantity || quantity <= 1" @click="quantity = (quantity ?? 1) - 1") −
          n-input-number(:show-button="false" v-model:value="quantity" :min="1" :max="state.options.length" :precision="0" :disabled="blocked" :input-props="{ inputmode: 'numeric', 'aria-label': 'Количество покупаемых слотов' }" aria-label="Количество покупаемых слотов")
          button(type="button" aria-label="Увеличить количество" :disabled="blocked || (quantity ?? 0) >= state.options.length" @click="quantity = (quantity ?? 0) + 1") +
      p.slot-price(aria-live="polite") Итого #[world-credits(:value="pack?.price ?? '—'" exact)]
      p(v-if="!state.writable" role="status") Покупка сейчас недоступна.
      n-button.buy-permanent(:theme-overrides="worldActionButtonTheme" type="primary" :loading="loading || command.busy.value" :disabled="blocked || !pack" @click="buySlots") Купить
    template(v-else-if="state?.options.length && !backpack")
      p Постоянная вместимость: {{ state.capacity }}. Оплата с личного баланса.
      .storage-expansion-options
        n-button(v-for="pack in state.options" :key="pack.code" size="small" :disabled="blocked" :aria-pressed="selected === pack.code" @click="choose(pack.code)") +{{ pack.slots }} мест#[world-credits(:value="pack.price ?? '0'" cost)]
      p(v-if="quote") Новая вместимость: {{ quote.terms.capacity_after }}. Стоимость: #[world-credits(:value="String(quote.terms.price_cr)")] .
      world-payment-sources(v-if="quote" mode="personal" :price="String(quote.terms.price_cr)")
      n-button(v-if="quote" :theme-overrides="worldActionButtonTheme" :loading="command.busy.value" :disabled="blocked" @click="confirm") Оплатить расширение
    p(v-if="receipt" role="status") {{ receipt }}
</template>
<style scoped>
.storage-expansion { display: grid; gap: .5rem; min-width: 0; }.storage-expansion p { margin: 0; }.storage-expansion-options { display: flex; flex-wrap: wrap; gap: .5rem; }
.slot-quantity { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
.storage-expansion-popover { position: relative; width: 100%; color: var(--text); gap: .6rem; }
.storage-expansion-popover > strong { padding-right: 2.75rem; }
.storage-add-cell { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .5rem; min-width: 0; width: 100%; min-height: 7.5rem; padding: .65rem; border: 1px dashed var(--primary); border-radius: .6rem; background: var(--primary-soft); color: var(--primary); cursor: pointer; }
.storage-add-cell svg { font-size: 1.5rem; }.storage-add-cell span { font-size: .75rem; }
.storage-add-cell:disabled { opacity: .5; cursor: default; }.storage-add-cell:focus-visible, .expansion-close:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.expansion-close { position: absolute; top: -.25rem; right: -.25rem; display: grid; place-items: center; width: 2.75rem; height: 2.75rem; padding: 0; border: 0; border-radius: .5rem; color: var(--text-muted); background: transparent; cursor: pointer; }
.expansion-close:hover { color: var(--text); background: var(--primary-soft); }
@media(max-width: 620px) { .slot-quantity { flex-wrap: wrap; gap: .4rem; } }
.slot-help { width:44px; height:44px; color:var(--primary); background:none; border:0; cursor:pointer; }
.slot-price { display:flex; justify-content:space-between; align-items:center; font-weight:600; }
.buy-permanent { min-height:44px; touch-action:manipulation; }
.slot-stepper { display:grid; grid-template-columns:44px 4rem 44px; gap:3px; }
.slot-stepper button { min-height:44px; border:1px solid var(--border); border-radius:.5rem; background:none; color:var(--text); font-size:1.25rem; touch-action:manipulation; cursor:pointer; }
.slot-stepper button:disabled { opacity:.45; cursor:default; }
.slot-stepper :deep(.n-input) { min-height:44px; align-items:center; font-size:1rem; }
.slot-stepper :deep(input) { text-align:center; }
</style>
