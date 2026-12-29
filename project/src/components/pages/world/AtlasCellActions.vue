<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { WorldMapData, WorldQuote } from '@/entities/world/types';
import type { MapPoint } from '@/entities/world/coordinates';
import { childGrid, cellStatus, explorationHint, gridPoint } from '@/entities/world/cellSurvey';
import { requiredExplorerLevel, quotedCellPrice } from '@/entities/world/mapSelection';
import { creditAmount, formatExactCredits } from '@/entities/world/credits';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import { loadExplorer, previewProfession, previewMapCells, worldError, type MapCellInput } from '@/services/api/world';

const props = defineProps<{ map: WorldMapData; point: MapPoint; command: WorldCommandRunner; disabled: boolean; docked?: boolean }>();
const emit = defineEmits<{ inside: [active: boolean] }>();
const labels = { open: 'Приобретена', closed: 'Не исследована', discovered: 'Исследована' };
const path = ref<MapPoint[]>([]);
const picked = ref<MapPoint>();
const target = computed(() => path.value.length ? picked.value : props.point);
const survey = computed(() => props.map.exploration?.survey);
const level = computed(() => (survey.value?.level ?? 0) + path.value.length);
const grid = computed(() => childGrid(props.map, path.value));
const state = computed(() => target.value && cellStatus(props.map, path.value, target.value));
const hint = computed(() => target.value && state.value === 'closed' ? explorationHint(props.map, path.value, target.value) : '');
const next = computed(() => target.value && childGrid(props.map, [...path.value, target.value]));
const elixir = computed(() => target.value && (props.map.exploration?.level ?? 0) < requiredExplorerLevel(target.value));
const coords = (p: MapPoint) => '(' + p.x + ', ' + p.y + ')';
const positions = Array.from({ length: 25 }, (_, i) => gridPoint(i));
const line = computed(() => {
  const count = (step: number) => [-2, -1, 0, 1, 2].filter(i => grid.value?.[12 + i * step] !== '0').length;
  return 'Ряд ' + count(1) + '/5 · Столбец ' + count(5) + '/5';
});
const error = ref(''), professionPending = ref(false), personal = ref(false);
const progress = ref('');
const canEnter = computed(() => !path.value.length && !!next.value);
const purchase = shallowRef<{ quote: WorldQuote; input: MapCellInput; price: string; charge: string }>();
const displayed = computed(() => purchase.value?.price ?? (target.value && quotedCellPrice(props.map, target.value)));
const submitted = ref(false);
const busy = computed(() => submitted.value || props.disabled || professionPending.value || !!progress.value || props.command.busy.value || !!props.command.pending.value);
const explorer = shallowRef<Awaited<ReturnType<typeof loadExplorer>>>();
let epoch = 0;
function reset() {
  epoch++;
  submitted.value = false;
  progress.value = '';
  explorer.value = undefined;
  purchase.value = undefined;
  professionPending.value = false;
  error.value = '';
}
function enter() {
  if (busy.value || !next.value || !target.value) return;
  path.value = [...path.value, target.value];
  picked.value = undefined;
  emit('inside', true);
}
function pick(p: MapPoint) {
  if (busy.value) return;
  picked.value = p;
  // A purchased square with a deeper survey has no further action at this level.
  if (next.value) enter();
}
function back() {
  if (busy.value) return;
  picked.value = path.value.at(-1);
  path.value = path.value.slice(0, -1);
  emit('inside', !!path.value.length);
}
watch([() => props.map, target, path], () => { personal.value = false; reset(); }, { flush: 'sync' });
watch(grid, value => {
  if (path.value.length && !value) {
    path.value = [];
    picked.value = undefined;
    emit('inside', false);
  }
});
watch(personal, value => {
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
  if (!p || !props.map.exploration?.allowed || !props.map.can_expand || busy.value || hint.value || state.value !== (action === 'buy' ? 'discovered' : 'closed')) return;
  const shown = displayed.value;
  const id = props.map.node_id, current = ++epoch;
  error.value = '';
  progress.value = action === 'explore' ? 'Исследуем клетку…'
    : quoteOnly || !shown || (personal.value && !purchase.value) ? 'Уточняем стоимость…' : 'Покупаем клетку…';
  try {
    if (action === 'buy' && purchase.value && !quoteOnly) {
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
      if (quoteOnly || !shown || shown !== price || input.top_up) {
        purchase.value = { quote, input, price, charge };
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
  purchase.value = undefined;
  try {
    const response = await props.command.submit('/nodes/' + props.map.node_id + '/map-buy', { ...input }, quote);
    if (!response && turn === epoch) submitted.value = false;
  } catch (cause) {
    if (turn === epoch) submitted.value = false;
    throw cause;
  }
}
const action = computed(() => {
  if (path.value.length || !props.map.exploration?.allowed) return;
  if (state.value === 'closed' && !hint.value) return {
    label: elixir.value ? 'Исследовать · 1 эликсир' : 'Исследовать', icon: 'compass', run: () => request('explore'),
  };
  if (state.value === 'discovered') return {
    label: !displayed.value || (personal.value && !purchase.value) ? 'Уточнить стоимость' : 'Приобрести за ' + formatExactCredits(displayed.value) + ' Cr',
    icon: 'coins', run: () => request('buy'),
  };
});
defineExpose({ action, busy, progress, canEnter, enter });
</script>

<template lang="pug">
.survey(v-if="grid || state === 'closed' || state === 'discovered'")
  template(v-if="grid")
    .row
      button.back(type="button" :disabled="busy" @click="back") ← Назад
      strong Уровень {{ level }}
    p(v-if="level === 6") {{ line }}
    p(v-else) Все 25 клеток исследованы. Покупайте только нужные.
    .grid(role="group" :aria-label="'Клетки уровня ' + level")
      button(v-for="(p,i) in positions" :key="i" type="button" :disabled="busy" :data-state="grid[i]" :class="{ centre: i === 12 }" :aria-pressed="picked?.x === p.x && picked?.y === p.y" :aria-label="coords(p) + ' · ' + labels[cellStatus(map,path,p)] + (level === 6 && grid[i] === '2' ? ' · Приблизить участок' : '')" @click="pick(p)")
        small(v-if="grid[i] === '1' && quotedCellPrice(map,p)") {{ formatExactCredits(quotedCellPrice(map,p) || '0') }}
        font-awesome-icon(v-else :icon="grid[i] === '2' ? 'check' : grid[i] === '1' ? 'coins' : 'compass'" aria-hidden="true")
    p(v-if="level === 6") Для прохода нужен целый ряд или столбец через центр. Достаточно исследования, без покупки.
    strong(v-if="picked && state") {{ coords(picked) }} · {{ labels[state] }}
  template(v-if="state === 'closed'")
    p(v-if="hint") {{ hint }}
    template(v-else)
      p(v-if="level === 5") Внутри откроются три клетки от края до центра.
      button.primary(v-if="!docked || path.length" type="button" :disabled="busy" :aria-busy="!!progress" @click="request('explore')")
        font-awesome-icon(:icon="progress ? 'spinner' : 'compass'" :spin="!!progress" aria-hidden="true")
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
  template(v-else-if="state === 'discovered'")
    p(v-if="level === 6") Покупка откроет для осмотра все 25 клеток внутри.
    p(v-if="displayed") Стоимость {{ formatExactCredits(displayed) }} Cr
      span(v-if="purchase && personal")  · С личного баланса {{ formatExactCredits(purchase.charge) }} Cr
    button.primary(v-if="!docked || path.length" type="button" :disabled="busy" :aria-busy="!!progress" @click="request('buy')")
      font-awesome-icon(:icon="progress ? 'spinner' : 'coins'" :spin="!!progress" aria-hidden="true")
      | {{ !displayed || (personal && !purchase) ? 'Уточнить стоимость' : 'Приобрести' }}
    label
      input(type="checkbox" v-model="personal" :disabled="busy")
      | Доплатить с личного баланса при нехватке бюджета
  p(v-if="error" role="alert") {{ error }}
  p.action-help(v-if="progress" role="status") {{ progress }}
  p.action-help(v-else-if="docked && action")
    font-awesome-icon(:icon="action.icon" aria-hidden="true")
    |  {{ action.label }} — кнопка слева на карте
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
.grid { display: grid; width: min(100%, 19rem); margin: auto; gap: 4px; grid-template-columns: repeat(5, minmax(0,1fr)); }
.grid button { aspect-ratio: 1; padding: 0; color: #a7afb8; background: #111417; }
.grid [data-state="2"] { background: #224539; color: #7dfbd0; }
.grid [data-state="1"] { background: #44331e; color: #ffc572; }
.grid .centre { border: 2px solid currentColor; }
.grid [aria-pressed=true] { outline: 2px solid var(--primary); outline-offset: -2px; }
</style>
