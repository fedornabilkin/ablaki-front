<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { WorldMapData, WorldQuote } from '@/entities/world/types';
import type { MapPoint } from '@/entities/world/coordinates';
import { territoryOffer, childGrid, cellStatus, explorationHint } from '@/entities/world/cellSurvey';
import { requiredExplorerLevel } from '@/entities/world/mapSelection';
import { creditAmount, formatExactCredits } from '@/entities/world/credits';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import { loadExplorer, previewProfession, previewMapCells, worldError, type MapCellInput } from '@/services/api/world';

const props = defineProps<{ map: WorldMapData; revision?: number; point: MapPoint; command: WorldCommandRunner; disabled: boolean; docked?: boolean; path?: MapPoint[] }>();
const path = computed(() => props.path ?? []);
const target = computed(() => props.point);
const survey = computed(() => props.map.exploration?.survey);
const level = computed(() => (survey.value?.level ?? 0) + path.value.length);
const grid = computed(() => childGrid(props.map, path.value));
const state = computed(() => target.value && cellStatus(props.map, path.value, target.value));
const hint = computed(() => target.value && state.value === 'closed' ? explorationHint(props.map, path.value, target.value) : '');
const next = computed(() => target.value && childGrid(props.map, [...path.value, target.value]));
const elixir = computed(() => target.value && (props.map.exploration?.level ?? 0) < requiredExplorerLevel(target.value));
const line = computed(() => {
  const count = (step: number) => [-2, -1, 0, 1, 2].filter(i => grid.value?.[12 + i * step] !== '0').length;
  return 'Ряд ' + count(1) + '/5 · Столбец ' + count(5) + '/5';
});
const error = ref(''), professionPending = ref(false), personal = ref(false);
const progress = ref('');
const canEnter = computed(() => !!next.value);
const purchase = shallowRef<{ quote: WorldQuote; input: MapCellInput; price: string; charge: string; deadline: number }>();
const offer = computed(() => target.value && territoryOffer(props.map, path.value, target.value));
const incomplete = computed(() => (offer.value?.known ?? 25) < 25);
const displayed = computed(() => purchase.value?.price ?? offer.value?.price);
const canBuy = computed(() => props.map.can_expand && !!props.map.exploration?.allowed &&
  state.value === 'discovered' && level.value !== 7 && !incomplete.value);
const review = ref(false);
const clarify = computed(() => review.value || !displayed.value || (personal.value && !purchase.value));
const submitted = ref(false);
const busy = computed(() => submitted.value || props.disabled || professionPending.value || !!progress.value || props.command.busy.value || !!props.command.pending.value);
const explorer = shallowRef<Awaited<ReturnType<typeof loadExplorer>>>();
let epoch = 0;
let expiry: ReturnType<typeof setTimeout> | undefined;
function forgetQuote() {
  clearTimeout(expiry);
  purchase.value = undefined;
}
function invalidateQuote(message = 'Карта обновилась. Уточните стоимость и проверьте условия покупки.') {
  forgetQuote();
  review.value = true;
  error.value = message;
}
function expired() {
  invalidateQuote('Срок предложения истёк. Уточните стоимость заново.');
}
// Never carry an offer between physical and nested cells with the same x/y.
const address = computed(() => [props.map.node_id, ...path.value.flatMap(p => [p.x, p.y]), target.value?.x, target.value?.y].join('/'));
function currentRevision(quote: WorldQuote) {
  return props.revision === undefined || quote.expected_revisions['node:' + props.map.node_id] === props.revision;
}
function reset() {
  epoch++;
  submitted.value = false;
  progress.value = '';
  explorer.value = undefined;
  forgetQuote();
  professionPending.value = false;
  error.value = '';
}
watch([address, () => props.map, () => props.revision, canBuy, () => offer.value?.price],
  ([key, , revision, allowed, price], [previous, , , wasAllowed, oldPrice]) => {
    if (key !== previous || !allowed || !wasAllowed) {
      reset();
      personal.value = false;
      review.value = false;
      return;
    }
    // A refresh does not cancel an already sent command or its pending receipt.
    if (submitted.value || props.command.pending.value) return;
    const saved = purchase.value;
    if (saved && price === oldPrice && revision !== undefined && currentRevision(saved.quote)
        && Object.keys(saved.quote.expected_revisions).length === 1) {
      if (Date.now() >= saved.deadline) expired();
      return;
    }
    // Account and payer revisions are not included in the map. Do not silently
    // reuse those terms, or turn a stale preview into a one-tap budget purchase.
    const pendingQuote = !!saved || !!progress.value;
    reset();
    if (price === '0.0000') personal.value = false;
    if (pendingQuote || review.value || price !== oldPrice) invalidateQuote();
  });

watch(personal, value => {
  if (!value && !purchase.value && !progress.value) return;
  reset();
  if (value && state.value === 'discovered') void request('buy', true);
});
onScopeDispose(reset);
// The first discoveries can earn experience only after the player opts into the profession.
async function profession() {
  if (busy.value || state.value !== 'closed' || !props.map.exploration?.allowed) return;
  const current = ++epoch, track = explorer.value;
  professionPending.value = true; error.value = '';
  try {
    if (!track) {
      const result = await loadExplorer();
      if (current === epoch) explorer.value = result;
      return;
    }
    if (track.enrolled && !track.next?.available) return;
    const action = track.enrolled ? 'level-up' : 'enroll';
    const quote = await previewProfession(track.id, action);
    if (current !== epoch || props.disabled) return;
    if (quote.terms.profession_id !== track.id) throw new Error('invalid-profession-quote');
    const result = await props.command.submit('/professions/' + track.id + '/' + action, {}, quote);
    if (result && current === epoch) explorer.value = undefined;
  } catch (cause) {
    if (current === epoch) error.value = worldError(cause);
  } finally { if (current === epoch) professionPending.value = false; }
}
async function request(action: 'explore' | 'buy', quoteOnly = false) {
  const p = target.value;
  if (!p || (action === 'buy' && incomplete.value) || !props.map.exploration?.allowed || !props.map.can_expand || busy.value || hint.value || state.value !== (action === 'buy' ? 'discovered' : 'closed')) return;
  const shown = displayed.value;
  const requestedAt = Date.now();
  const id = props.map.node_id, current = ++epoch;
  error.value = '';
  progress.value = action === 'explore' ? 'Исследуем клетку…'
    : quoteOnly || clarify.value ? 'Уточняем стоимость…' : 'Покупаем клетку…';
  try {
    if (action === 'buy' && purchase.value && !quoteOnly) {
      if (Date.now() >= purchase.value.deadline) return expired();
      if (!currentRevision(purchase.value.quote)) return invalidateQuote();
      await pay(purchase.value.input, purchase.value.quote, current);
      return;
    }
    const input: MapCellInput = { cells: [{ x: p.x, y: p.y }], top_up: action === 'buy' && personal.value,
      use_elixir: action === 'explore' && !!elixir.value, ...(path.value.length ? { path: path.value } : {}) };
    const quote = await previewMapCells(id, action, input);
    if (current !== epoch || props.disabled) return;
    const terms = quote.terms;
    if (terms.node_id !== id || terms.action !== action || !Array.isArray(terms.cells) || terms.cells.length !== 1 ||
        terms.cells[0]?.x !== p.x || terms.cells[0]?.y !== p.y ||
        (!input.path && terms.path !== undefined) ||
        (input.path && (!Array.isArray(terms.path) || input.path.length !== terms.path.length ||
          input.path.some((q, i) => q.x !== (terms.path as MapPoint[])[i]?.x || q.y !== (terms.path as MapPoint[])[i]?.y)))) {
      throw new Error('invalid-map-quote');
    }
    if (action === 'buy') {
      const charge = creditAmount(terms.personal_charge);
      if (!input.top_up && charge !== '0.0000') throw new Error('unexpected-charge');
      const price = creditAmount(terms.price);
      const deadline = requestedAt + (quote.expires_at - quote.server_time) * 1000;
      if (!Number.isSafeInteger(deadline) || Date.now() >= deadline) return expired();
      if (!currentRevision(quote)) return invalidateQuote('Версия карты изменилась. Обновите карту и уточните стоимость.');
      if (quoteOnly || review.value || !shown || shown !== price || input.top_up) {
        review.value = false;
        purchase.value = { quote, input, price, charge, deadline };
        expiry = setTimeout(expired, deadline - Date.now());
        if (shown && shown !== price) error.value = 'Цена изменилась. Проверьте новую стоимость.';
        return;
      }
      await pay(input, quote, current);
    } else {
      if (terms.price !== '0.0000' || terms.use_elixir !== input.use_elixir) throw new Error('invalid-map-quote');
      await props.command.submit('/nodes/' + id + '/map-explore', { ...input }, quote);
    }
  } catch (cause) {
    if (current === epoch) error.value = worldError(cause);
  } finally {
    if (current === epoch) progress.value = '';
  }
}
async function pay(input: MapCellInput, quote: WorldQuote, turn: number) {
  submitted.value = true;
  forgetQuote();
  try {
    const response = await props.command.submit('/nodes/' + props.map.node_id + '/map-buy', { ...input }, quote);
    if (!response && turn === epoch) submitted.value = false;
  } catch (cause) {
    if (turn === epoch) submitted.value = false;
    throw cause;
  }
}
const action = computed(() => {
  if (!props.map.can_expand || !props.map.exploration?.allowed) return;
  if (state.value === 'closed' && !hint.value) return {
    label: elixir.value ? 'Исследовать · 1 эликсир' : 'Исследовать', icon: 'search', run: () => request('explore'),
  };
  if (canBuy.value) return {
    label: clarify.value ? 'Уточнить стоимость' : 'Приобрести за ' + formatExactCredits(displayed.value) + ' Cr',
    icon: 'coins', run: () => request('buy'),
  };
});
defineExpose({ action, busy, progress, canEnter });
</script>

<template lang="pug">
.survey(v-if="grid || state === 'closed' || state === 'discovered'")
  template(v-if="grid && level === 6")
    strong {{ line }}
    p Для прохода нужен целый ряд или столбец через центр. Достаточно исследования, без покупки.
  p(v-if="level === 7 && state === 'open'") Приобретена при исследовании без доплаты.
  template(v-if="state === 'closed'")
    p(v-if="hint") {{ hint }}
    template(v-else)
      p(v-if="level === 5") Внутри откроются три клетки от края до центра.
      button.primary(v-if="!docked" type="button" :disabled="busy" :aria-busy="!!progress" @click="request('explore')")
        font-awesome-icon(:icon="progress ? 'spinner' : 'search'" :spin="!!progress" aria-hidden="true")
        | {{ elixir ? 'Исследовать · 1 эликсир' : 'Исследовать' }}
    template(v-if="map.exploration?.allowed && (map.exploration.level < 2 || elixir)")
      p(v-if="explorer === null") Профессия пока недоступна.
      template(v-else-if="explorer?.enrolled")
        p Исследователь · уровень {{ explorer.level }} · Опыт {{ explorer.xp }}{{ explorer.next ? ' из ' + explorer.next.required_xp : '' }}
        button(v-if="explorer.next?.available" type="button" :disabled="busy" @click="profession") Повысить до уровня {{ explorer.next.level }}
        p(v-else-if="explorer.next") Набирайте опыт, исследуя доступные клетки рядом с центром.
      template(v-else)
        p(v-if="explorer") Выберите профессию, чтобы получать опыт за исследования и открывать дальние клетки без эликсира.
        button(type="button" :disabled="busy" @click="profession") {{ explorer ? 'Стать исследователем' : 'Профессия «Исследователь»' }}
  template(v-else-if="state === 'discovered' && level !== 7 && map.can_expand && map.exploration?.allowed")
    p(v-if="incomplete") Исследовано {{ offer?.known }} из 25. Приблизьте участок для покупки по одной клетке или исследуйте все для покупки целиком.
    p(v-else-if="offer?.known === 25") Все клетки исследованы. Покупка откроет весь оставшийся участок.
    p(v-if="level === 6") Внутри откроются 25 клеток без доплаты.
    p(v-if="offer && displayed === '0.0000'") Уже входит в стоимость участка.
    p(v-if="displayed && !review") Стоимость {{ formatExactCredits(displayed) }} Cr
      span(v-if="purchase && personal")  · С личного баланса {{ formatExactCredits(purchase.charge) }} Cr
    button.primary(v-if="!docked && !incomplete" type="button" :disabled="busy" :aria-busy="!!progress" @click="request('buy')")
      font-awesome-icon(:icon="progress ? 'spinner' : 'coins'" :spin="!!progress" aria-hidden="true")
      | {{ clarify ? 'Уточнить стоимость' : 'Приобрести' }}
    label(v-if="!incomplete && displayed !== '0.0000'")
      input(type="checkbox" v-model="personal" :disabled="busy")
      | Доплатить с личного баланса при нехватке бюджета
  p(v-if="error" role="alert") {{ error }}
  p.action-help(v-if="progress" role="status") {{ progress }}
  p.action-help(v-else-if="docked && action")
    font-awesome-icon(:icon="action.icon" aria-hidden="true")
    |  {{ action.label }} — кнопка рядом с выбранной клеткой
</template>
<style scoped>
.survey { display: grid; gap: .6rem; min-width: 0; }
.row, button, label { display: flex; align-items: center; gap: .55rem; }
.row { justify-content: space-between; }
button, label { min-height: 44px; font: inherit; cursor: pointer; }
button { justify-content: center; padding: .45rem .75rem; background: var(--bg-surface-2); color: var(--text); border-radius: .55rem; border: 1px solid #ffffff36; font-weight: 650; }
button:disabled { opacity: .6; cursor: default; }
.primary { color: #180e03; background: var(--primary); border-color: transparent; font-weight: 800; }
p, label { margin: 0; color: var(--text-muted); line-height: 1.4; font-size: .9rem; }
input { accent-color: var(--primary); width: 1.2rem; height: 1.2rem; flex: none; }
</style>
