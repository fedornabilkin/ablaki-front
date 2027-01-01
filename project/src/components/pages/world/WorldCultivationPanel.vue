<script setup lang="ts">
import ItemCellContent from '@/components/ItemCellContent.vue';
import WorldSectionHeading from './WorldSectionHeading.vue';
import WorldPanel from './WorldPanel.vue';
import WorldSlotGrid from './WorldSlotGrid.vue';
import { cultivationStage } from '@/entities/world/cultivation';

import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import WorldPaymentSources from './WorldPaymentSources.vue';
import { worldActionButtonTheme, worldDangerButtonTheme, worldNeutralButtonTheme } from '@/entities/world/theme';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton } from 'naive-ui';
import { needsPersonalTopUp } from '@/entities/world/credits';
import { useWorldBudget } from '@/hooks/useWorldBudget';
import { usePageVisibility } from '@/hooks/usePageVisibility';
import { loadCultivation, loadCrops, previewCultivation, type CultivationAction } from '@/services/api/worldCultivation';
import { worldError } from '@/services/api/world';
import type { WorldQuote } from '@/entities/world/types';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import WorldHelpHint from './WorldHelpHint.vue';
const props = withDefaults(defineProps<{ bedId: number; session: number; command: WorldCommandRunner; droppedCrop?: { id: number; sequence: number } | null; active?: boolean }>(), { active: true });
const personalContribution = ref(false);
const digReceipt = ref<string | null>(null);
const harvestReceipt = ref<{ amount: string; saleNode: number | null } | null>(null);
const payerNode = ref<number | null>(null);
const { available: availableBudget, refresh: refreshBudget } = useWorldBudget(payerNode, computed(() => props.session));
const state = shallowRef<Awaited<ReturnType<typeof loadCultivation>> | null>(null), crops = shallowRef<Awaited<ReturnType<typeof loadCrops>>['items']>([]);
const error = ref(''), loading = ref(false), calculating = ref(false), selected = ref<number | null>(null), page = ref(1), pages = ref(1);
const loadFailed = ref(false);
let retryAt = 0;
const quote = shallowRef<{ action: CultivationAction; input: Record<string, unknown>; value: WorldQuote } | null>(null);
const now = ref(Math.floor(Date.now() / 1000)); let offset = 0, generation = 0, previewGeneration = 0, disposed = false;
const visible = usePageVisibility();
const checkedDeadlines = new Set<string>();
let cataloguePage: number | null = null;
const labels: Record<CultivationAction, string> = { dig: 'Вскопать грядку', sow: 'Посадить семена', water: 'Полить', mulch: 'Укрыть волокном', harvest: 'Собрать урожай', cancel: 'Очистить грядку' };
const timerTheme = { ...worldNeutralButtonTheme, opacityDisabled: '1', textColorDisabled: 'var(--text)' };
const cycle = computed(() => state.value?.cycle), crop = computed(() => crops.value.find(c => c.id === selected.value));
const stage = computed(() => cultivationStage(state.value, now.value));
const locked = computed(() => !visible.value || props.active === false || loading.value || loadFailed.value || calculating.value || props.command.busy.value || Boolean(props.command.pending.value) || !state.value?.writable);
const materials = computed(() => (quote.value?.value.terms.materials ?? []) as { name: string; quantity: number; have: number; available: boolean }[]);
const tool = computed(() => quote.value?.value.terms.tool as { name: string; durability: number; wear: number; available: boolean } | undefined);
const canConfirm = computed(() => materials.value.every(m => m.available) && tool.value?.available !== false && (quote.value?.value.terms.output as { fits?: boolean } | undefined)?.fits !== false);
const canMulch = computed(() => state.value?.owner && state.value.writable && cycle.value?.mulchFibre && cycle.value.watering_step === 2
  && !cycle.value.mulched && (stage.value?.kind === 'water_wait' || stage.value?.kind === 'water'));
function dismissAlternative() {
  quote.value = null;
  if (primaryAction.value) void preview(primaryAction.value);
}
const primaryAction = computed(() => stage.value?.action ?? null);
const ready = computed(() => quote.value?.action === primaryAction.value && canConfirm.value && !paymentRequired.value);
const cost = computed(() => [...materials.value.map(m => `${m.quantity} ${m.name}`), ...(tool.value ? [`${tool.value.name}: ${tool.value.wear} прочности`] : [])].join(', ') || 'бесплатно');
const price = computed(() => typeof quote.value?.value.terms.price_cr === 'string' ? quote.value.value.terms.price_cr : '0');
const paymentRequired = computed(() => !personalContribution.value && needsPersonalTopUp(price.value, availableBudget.value));
const duration = (seconds: number) => { const s = Math.max(0, Math.ceil(seconds)); return s >= 3600 ? `${Math.floor(s / 3600)} ч ${Math.floor(s % 3600 / 60)} мин` : `${Math.floor(s / 60)} мин ${s % 60} с`; };
const countdown = (seconds: number) => { const s = Math.max(0, Math.ceil(seconds)); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':'); };
async function load(refreshFunds = true) {
  const current = ++generation; previewGeneration++; loading.value = true; calculating.value = false; loadFailed.value = false; error.value = ''; quote.value = null;
  try {
    const requestedPage = page.value;
    const [bed, catalogue] = await Promise.all([loadCultivation(props.bedId), cataloguePage === requestedPage ? Promise.resolve(null) : loadCrops(requestedPage)]);
    if (disposed || current !== generation) return;
    state.value = bed; offset = bed.server_time - Math.floor(Date.now() / 1000); now.value = bed.server_time;
    if (catalogue) { crops.value = catalogue.items; pages.value = catalogue.pageCount; cataloguePage = requestedPage; }
    if (refreshFunds) void refreshBudget();
    if (!crops.value.some(c => c.id === selected.value)) selected.value = crops.value[0]?.id ?? null;
    return true;
  } catch (cause) { if (!disposed && current === generation) { error.value = worldError(cause); loadFailed.value = true; retryAt = now.value + 5; } return false; }
  finally { if (!disposed && current === generation) loading.value = false; }
}
async function preview(action: CultivationAction) {
  if (locked.value || (action === 'sow' && !selected.value)) return;
  const current = ++previewGeneration; calculating.value = true; error.value = ''; quote.value = null;
  const input = { ...(action === 'sow' ? { crop_revision_id: selected.value } : {}), ...(action !== 'mulch' && personalContribution.value ? { top_up: true } : {}) };
  try { const value = await previewCultivation(props.bedId, action, input); if (!disposed && current === previewGeneration) { quote.value = { action, input, value }; payerNode.value = Number(value.terms.price_cr) > 0 && typeof value.terms.payer_node_id === 'number' ? value.terms.payer_node_id : null; } }
  catch (cause) { if (!disposed && current === previewGeneration) error.value = worldError(cause); }
  finally { if (!disposed && current === previewGeneration) calculating.value = false; }
}
async function confirm() {
  if (!quote.value || locked.value || !canConfirm.value) return;
  if (quote.value.action === 'mulch' && (!canMulch.value || quote.value.value.terms.mulch_fibre !== cycle.value?.mulchFibre)) return;
  const q = quote.value; quote.value = null;
  await props.command.submit(`/beds/${props.bedId}/${q.action}`, q.input, q.value);
  if (props.command.error.value) error.value = props.command.error.value;
  if (!disposed && !props.command.pending.value && !props.command.error.value) await load();
}
async function execute() {
  if (!ready.value || locked.value || !quote.value) return;
  const shown = quote.value, current = ++previewGeneration, bed = props.bedId, session = props.session; calculating.value = true; error.value = '';
  try {
    const fresh = await previewCultivation(props.bedId, shown.action, shown.input);
    if (disposed || current !== previewGeneration) return;
    quote.value = { ...shown, value: fresh };
    if (JSON.stringify(fresh.terms) !== JSON.stringify(shown.value.terms)) { error.value = 'Условия изменились. Проверьте обновлённый расход ресурсов.'; return; }
    const result = await props.command.submit(`/beds/${props.bedId}/${shown.action}`, shown.input, fresh);
    if (props.command.error.value) error.value = props.command.error.value;
    if (disposed || props.bedId !== bed || props.session !== session) return;
    if (result && shown.action === 'dig' && typeof fresh.terms.worker_reward_cr === 'string') digReceipt.value = fresh.terms.worker_reward_cr;
    if (result && shown.action === 'harvest' && typeof fresh.terms.harvest_reward_cr === 'string') {
      const node = fresh.terms.sale_node_id;
      harvestReceipt.value = { amount: fresh.terms.harvest_reward_cr, saleNode: typeof node === 'number' && Number.isSafeInteger(node) && node > 0 ? node : null };
    }
    if (!disposed && !props.command.pending.value && !props.command.error.value) await load();
  } catch (cause) { if (!disposed && current === previewGeneration) error.value = worldError(cause); }
  finally { if (!disposed && current === previewGeneration) calculating.value = false; }
}
watch([() => props.bedId, () => props.session], () => { checkedDeadlines.clear(); cataloguePage = null; state.value = null; crops.value = []; digReceipt.value = null; harvestReceipt.value = null; payerNode.value = null; personalContribution.value = false; if (props.active !== false) void load(); }, { immediate: true });
watch(page, () => { if (props.active !== false) void load(); });
watch(selected, () => { quote.value = null; previewGeneration++; calculating.value = false; }, { flush: 'sync' });
watch(personalContribution, () => { quote.value = null; previewGeneration++; calculating.value = false; }, { flush: 'sync' });
watch(primaryAction, () => { quote.value = null; previewGeneration++; calculating.value = false; }, { flush: 'sync' });
watch([primaryAction, selected, personalContribution, loading, props.command.busy, props.command.pending], () => { if (primaryAction.value && !locked.value && !quote.value) void preview(primaryAction.value); }, { flush: 'post' });
const pendingSeed = ref<number | null>(null);
function dragSeed(event: DragEvent, id: number) { if (event.dataTransfer) { event.dataTransfer.setData('application/x-ablaki-crop', String(id)); event.dataTransfer.effectAllowed = 'copy'; } }
function plantDropped(id: number) {
  if (!Number.isSafeInteger(id) || !crops.value.some(c => c.id === id) || !state.value?.dug || cycle.value) return;
  pendingSeed.value = id; selected.value = id;
  if (ready.value && !locked.value) { pendingSeed.value = null; void execute(); }
}
function dropSeed(event: DragEvent) { plantDropped(Number(event.dataTransfer?.getData('application/x-ablaki-crop'))); }
let handledDrop = -1;
watch([() => props.droppedCrop, loading], () => {
  const drop = props.droppedCrop;
  if (!drop || loading.value || !state.value || drop.sequence === handledDrop) return;
  handledDrop = drop.sequence; plantDropped(drop.id);
}, { immediate: true, flush: 'post' });
watch([ready, locked, state], () => {
  if (pendingSeed.value !== null && pendingSeed.value === selected.value && ready.value && !locked.value) { pendingSeed.value = null; void execute(); }
});
watch(() => props.bedId, () => { pendingSeed.value = null; });
const timer = setInterval(() => {
  now.value = Math.floor(Date.now() / 1000) + offset;
  checkDeadlines();
}, 1000);
function checkDeadlines() {
  if (loadFailed.value && visible.value && props.active !== false && !loading.value && now.value >= retryAt && !props.command.busy.value && !props.command.pending.value) { void load(false); return; }
  if (!visible.value || props.active === false || !cycle.value || !state.value || locked.value) return;
  const due = [cycle.value.ready_at, cycle.value.expires_at, cycle.value.water_due_at, cycle.value.water_deadline_at]
    .filter((t): t is number => t !== null && state.value!.server_time < t && now.value >= t && !checkedDeadlines.has(`${cycle.value!.id}:${t}`));
  if (!due.length) return;
  due.forEach(t => checkedDeadlines.add(`${cycle.value!.id}:${t}`));
  void load(false).then(success => { if (!success) due.forEach(t => checkedDeadlines.delete(`${cycle.value?.id}:${t}`)); });
}
watch([visible, () => props.active], () => { if (!visible.value || props.active === false) return; if (!state.value && !loading.value) void load(); else checkDeadlines(); });
onScopeDispose(() => { disposed = true; generation++; previewGeneration++; clearInterval(timer); });
</script>
<template lang="pug">
world-panel.cultivation-panel(inset aria-label="Грядка" @dragover.prevent @drop.prevent.stop="dropSeed")
  world-section-heading.cultivation-heading(icon="seedling" :title="stage?.title ?? 'Выращивание'")
    world-help-hint(label="Как выращивать урожай")
      p Вскопайте землю, посадите семена, полейте сразу и повторно по таймеру, затем соберите урожай.
      p Семена, вода и лопата — из рюкзака садовода.
      p(v-if="state?.owner && !state.shared") Урожай поступит в мини-склад. Если его нет, урожай поступит в ваш рюкзак.
      p(v-if="state?.shared") Садовод ухаживает за посевом до сбора. Урожай поступает в мини-склад огорода, где его можно купить при открытой продаже.
      p(v-if="state?.shared && !state.owner") Перед посевом проверьте оплату за сбор. Она резервируется в бюджете огорода до передачи урожая. При отмене резерв возвращается владельцу.
      p(v-else-if="state && !state.owner") Помогите владельцу вскопать грядку: оплата поступит из бюджета огорода на ваш баланс. Лопата нужна своя.
  n-alert(closable v-if="error" type="error") {{ error }}
  n-alert(closable v-if="digReceipt !== null" type="success" @close="digReceipt = null")
    | Грядка вскопана.
    template(v-if="Number(digReceipt) > 0")  Зачислено: #[world-credits(:value="digReceipt")].
  n-alert(closable v-if="harvestReceipt" type="success" @close="harvestReceipt = null")
    | Урожай на мини-складе. Зачислено #[world-credits(:value="harvestReceipt.amount")].
    router-link(v-if="harvestReceipt.saleNode" :to="`/world/nodes/${harvestReceipt.saleNode}`") Купить на мини-складе
  template(v-if="state")
    p(v-if="typeof quote?.value.terms.harvest_reward_cr === 'string'") {{ quote.action === 'sow' ? 'Оплата за полный урожай' : 'Оплата за сбор' }} · #[world-credits(:value="quote.value.terms.harvest_reward_cr")].
    p(v-if="typeof quote?.value.terms.worker_reward_cr === 'string' && Number(quote.value.terms.worker_reward_cr) > 0") Оплата: #[world-credits(:value="quote.value.terms.worker_reward_cr")].
    p(v-if="state.occupiedByOther") На грядке растёт урожай другого садовода.
    template(v-else-if="!cycle")
      .cultivation-dig(v-if="!state.dug")
        n-button(:theme-overrides="worldActionButtonTheme" type="primary" :disabled="locked || !ready" @click="execute")
          template(#icon)
            font-awesome-icon(icon="hammer" aria-hidden="true")
          | Вскопать
        world-help-hint(label="Расход прочности лопаты" symbol="!")
          p {{ tool ? `Расходуется ${tool.wear} ед. прочности лопаты. ${tool.available ? 'Лопата доступна.' : 'Нужна исправная лопата в рюкзаке.'}` : 'Для перекопки нужна исправная лопата в рюкзаке.' }}
      template(v-else-if="state.owner || state.shared")
        world-slot-grid.crop-tiles(label="Культуры для посадки")
          item-cell-content.crop-tile(
            as="button" :name="entry.name" :description="entry.description" :code="entry.item_code" icon="seedling"
            :quantity="entry.seed_quantity" count-label="Семян для посева" v-for="entry in crops"
            :key="entry.id" type="button" :class="{ selected: selected === entry.id }"
            :aria-pressed="selected === entry.id" :disabled="locked" :draggable="!locked"
            @dragstart="dragSeed($event, entry.id)" @click="selected = entry.id"
          )
            template(#info)
              p Урожай · {{ entry.yield_quantity }} шт.
            small(:aria-label="`Семян: ${entry.seed_quantity}, урожай: ${entry.yield_quantity}`") Урожай ×{{ entry.yield_quantity }}
        .cultivation-actions(v-if="pages > 1")
          n-button(:theme-overrides="worldActionButtonTheme" :disabled="page <= 1 || locked" @click="page--") Назад
          span {{ page }} / {{ pages }}
          n-button(:theme-overrides="worldActionButtonTheme" :disabled="page >= pages || locked" @click="page++") Далее
        template(v-if="crop")
          .crop-summary
            span(:title="`Время роста: ${duration(typeof quote?.value.terms.grow_seconds === 'number' ? quote.value.terms.grow_seconds : crop.grow_seconds)}`")
              font-awesome-icon(icon="clock" aria-hidden="true")
              |  {{ duration(typeof quote?.value.terms.grow_seconds === 'number' ? quote.value.terms.grow_seconds : crop.grow_seconds) }}
            world-help-hint(label="Полив и сбор урожая")
              p Семян: {{ crop.seed_quantity }} · Урожай: {{ crop.yield_quantity }}.
              p(v-if="crop.water_quantity") Два полива: сразу после посадки и повторно по таймеру. Каждый расходует {{ crop.water_quantity }} ед. воды.
              p Соберите урожай в течение {{ duration(crop.harvest_window_seconds) }} после созревания.
        n-button(:theme-overrides="worldActionButtonTheme" type="primary" :disabled="locked || !ready" @click="execute")
          template(#icon)
            font-awesome-icon(icon="seedling" aria-hidden="true")
          | Посадить семена
    template(v-else)
      h3 {{ cycle.name }}
      n-alert(closable v-if="cycle.state === 'expired'" type="error") Урожай погиб: срок сбора истёк. Уберите остатки, чтобы подготовить новый посев.
      n-alert(closable v-else-if="cycle.water_missed" type="warning") Полив пропущен. Урожай уменьшен вдвое; рост продолжается.
      n-alert(closable v-if="cycle.event_loss_bps" type="warning") Погодные события уменьшили урожай на {{ cycle.event_loss_bps / 100 }}%. Защита теплицы уже учтена.
      .cultivation-current(v-if="stage")
        n-button.cultivation-timer(:class="{ 'water-timer': stage.kind === 'water' || stage.kind === 'water_wait', 'harvest-timer': stage.kind === 'growing' || stage.kind === 'harvest' }" :theme-overrides="timerTheme" :type="primaryAction ? 'primary' : 'default'" :disabled="locked || !primaryAction || !ready" @click="stage.kind === 'expired' ? confirm() : execute()")
          template(#icon)
            font-awesome-icon(:icon="stage.icon" aria-hidden="true")
          .timer-label
            span {{ stage.button }}
            strong(v-if="stage.until !== null") {{ countdown(stage.until - now) }}
        small(v-if="stage.until !== null") {{ primaryAction ? 'Время на действие' : 'До доступности действия' }}
      p(v-if="cycle.mulched" role="status") Грядка укрыта. Второй полив не нужен.
      .cultivation-actions(v-if="canMulch && quote?.action !== 'mulch'")
        n-button(:theme-overrides="worldNeutralButtonTheme" :disabled="locked" @click="preview('mulch')")
          template(#icon)
            font-awesome-icon(icon="seedling" aria-hidden="true")
          | Мульчировать
        world-help-hint(label="Как работает мульча")
          p Волокно из рюкзака заменяет второй полив. Погода по-прежнему влияет на урожай.
      .cultivation-actions(v-if="stage?.kind !== 'expired'")
        n-button(:theme-overrides="worldNeutralButtonTheme" quaternary :disabled="locked" @click="preview('cancel')")
          template(#icon)
            font-awesome-icon(icon="times" aria-hidden="true")
          | Очистить грядку
    .cultivation-cost(v-if="quote" aria-live="polite")
      .cultivation-heading
        span Расход ресурсов
        world-help-hint(label="Ресурсы для действия")
          p {{ labels[quote.action] }}: {{ cost }}.
          p(v-if="tool") {{ tool.name }}: {{ tool.durability }} прочности. Расход: {{ tool.wear }}.
      .cultivation-resources(v-if="quote.action !== 'cancel'")
        span(v-for="(material, i) in materials" :key="i" :class="{ missing: !material.available }" :title="material.available ? 'Хватает' : 'Недостаточно'")
          font-awesome-icon(:icon="material.available ? 'check' : 'times'" aria-hidden="true")
          |  {{ material.name }} {{ material.have }}/{{ material.quantity }}
        world-credits(:value="price ?? '0'" cost)
      world-payment-sources(v-if="quote.action !== 'cancel' && Number(price) > 0" v-model:checked="personalContribution" :price="price" :available="availableBudget" :disabled="locked")
      p.missing(v-if="quote.action !== 'cancel' && paymentRequired") В бюджете не хватает кредитов. Выберите «Баланс аккаунта» или пополните бюджет огорода.
      p(v-if="quote.action === 'cancel'") Посев будет убран без возврата потраченных ресурсов.
      template(v-if="quote.action === 'mulch' && canMulch")
        p Вместо второго полива потратите волокно из рюкзака. При очистке грядки оно не вернётся.
        .cultivation-actions
          n-button(:theme-overrides="worldActionButtonTheme" type="primary" :disabled="locked || !canConfirm || quote.value.terms.mulch_fibre !== cycle?.mulchFibre" @click="confirm") Укрыть за {{ quote.value.terms.mulch_fibre }} шт.
          n-button(:theme-overrides="worldNeutralButtonTheme" :disabled="locked" @click="dismissAlternative") Назад
      p.missing(v-if="tool && !tool.available") Нужна исправная лопата в рюкзаке.
      p(v-if="quote.action === 'harvest'") Будет собрано: {{ quote.value.terms.output?.quantity }} шт.
      p.missing(v-if="!canConfirm && quote.action === 'mulch'") Не хватает волокна в рюкзаке.
      p.missing(v-else-if="!canConfirm") Проверьте ресурсы, лопату и свободные ячейки склада огорода.
      n-button(:theme-overrides="worldDangerButtonTheme" v-if="quote.action === 'cancel' && stage?.kind !== 'expired'" type="error" :disabled="locked || !canConfirm" @click="confirm")
        template(#icon)
          font-awesome-icon(icon="times" aria-hidden="true")
        | Очистить грядку
    p(v-if="calculating" role="status") Проверяем расход ресурсов…
    n-button(:theme-overrides="worldActionButtonTheme" v-if="loadFailed" :disabled="loading" @click="load()") Обновить грядку
    n-button(:theme-overrides="worldActionButtonTheme" v-else-if="error && primaryAction" :disabled="locked" @click="preview(primaryAction)") Повторить расчёт
</template>
<style scoped>
.cultivation-panel { display: grid; gap: .75rem; min-width: 0; }
.cultivation-panel h2 { margin: 0; font-size: 1rem; }.cultivation-panel h3 { margin: 0; font-size: .9rem; }
.cultivation-panel p { margin: 0; font-size: .875rem; }
.cultivation-dig { display: flex; align-items: center; gap: .5rem; }
:deep(.crop-tile) { display: grid; align-content: start; gap: .35rem; min-width: 0; min-height: 7.5rem; padding: .65rem; border: 1px solid var(--border); border-radius: .6rem; color: var(--text); background: var(--bg-base); text-align: left; cursor: pointer; }
:deep(.crop-tile.selected) { border-color: var(--primary); box-shadow: inset 0 0 0 1px var(--primary); background: var(--primary-soft); }
:deep(.crop-tile:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
:deep(.crop-tile) small { font-size: .8125rem; color: var(--text-muted); }
.crop-summary, .cultivation-resources { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem .65rem; font-size: .8125rem; color: var(--text-muted); }.crop-summary { justify-content: space-between; }
.cultivation-cost { display: grid; gap: .5rem; padding-top: .6rem; border-top: 1px solid var(--border); font-size: .875rem; }
.cultivation-heading, .cultivation-actions { display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; justify-content: space-between; }
.cultivation-current { display: grid; justify-items: start; gap: .4rem; }
.cultivation-timer { width: auto; max-width: 100%; height: auto; min-height: 3.25rem; padding: .65rem .85rem; }
.timer-label { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: .6rem; white-space: normal; }
.timer-label strong { font-size: .9rem; font-variant-numeric: tabular-nums; }
.cultivation-current > small { color: var(--text-muted); font-size: .75rem; text-align: center; }

p { color: var(--text-muted); }
.missing { color: #e66a68; }
</style>
