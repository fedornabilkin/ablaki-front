<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton } from 'naive-ui';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import { worldError } from '@/services/api/world';
import { previewBudgetCollection, type ChildBalances, type CollectionLevel } from '@/services/api/worldEconomy';
import WorldCredits from './WorldCredits.vue';

const props = defineProps<{ nodeId: number; balances: ChildBalances; writable: boolean; command: WorldCommandRunner }>();
const emit = defineEmits<{ collected: [amount: string]; refresh: [] }>();
const { busy, pending } = props.command;
const options = computed(() => [
  { value: 'all', label: 'Все', amount: props.balances.available },
  { value: 1, label: '1 уровень', amount: props.balances.first },
  { value: 'first_two', label: '2 уровня', amount: props.balances.firstTwo },
] as const);
const selected = ref<CollectionLevel | null>(null);
const loading = ref(false), error = ref('');
const stale = ref(false);
const disabled = computed(() => !props.writable || busy.value || !!pending.value || props.balances.available === '0.0000');
const preview = shallowRef<Awaited<ReturnType<typeof previewBudgetCollection>> | null>(null);
let generation = 0;
function reset() {
  generation++;
  selected.value = null;
  loading.value = false;
  preview.value = null;
  stale.value = false;
  error.value = '';
}
watch([() => props.nodeId, () => props.balances, () => props.writable], reset, { flush: 'sync' });
onScopeDispose(reset);

async function calculate(level: CollectionLevel) {
  if (disabled.value || loading.value) return;
  reset();
  selected.value = level;
  const current = generation;
  loading.value = true;
  try {
    const result = await previewBudgetCollection(props.nodeId, level);
    if (current !== generation) return;
    const available = options.value.find(option => option.value === level)?.amount;
    if (available !== undefined && result.amount !== available) {
      stale.value = true;
      return;
    }
    preview.value = result;
  } catch (cause) {
    if (current === generation) error.value = worldError(cause);
  } finally {
    if (current === generation) loading.value = false;
  }
}
async function collect() {
  const plan = preview.value;
  if (!plan || disabled.value) return;
  reset();
  const current = generation;
  const result = await props.command.submit(`/nodes/${props.nodeId}/budget-collect`, plan.input, plan.quote);
  if (current !== generation || pending.value) return;
  if (result?.amount === plan.amount && (result.count === undefined || result.count === plan.count)) emit('collected', result.amount);
  else emit('refresh');
}
</script>
<template lang="pug">
section.child-balances(aria-label="Балансы дочерних объектов")
  .balance-row
    span В дочерних объектах
    world-credits(:value="balances.budget" exact)
  .balance-row(v-if="balances.available !== balances.budget")
    span Доступно для сбора
    world-credits(:value="balances.available" exact)
  strong Собрать
  .collection-controls(role="group" aria-label="Собрать средства с дочерних объектов")
    n-button(v-for="option in options" :key="option.value" size="small" :type="selected === option.value ? 'primary' : 'default'" :loading="loading && selected === option.value" :disabled="disabled || loading || option.amount === '0.0000'" @click="calculate(option.value)") {{ option.label }}
  small «2 уровня» включает дочерние объекты и их детей.
  n-alert(v-if="error" type="error") {{ error }}
  n-alert(v-if="stale" type="warning")
    p Доступная сумма изменилась. Обновите баланс и повторите расчёт.
    n-button(size="small" @click="emit('refresh')") Обновить баланс
  template(v-if="preview")
    p В бюджет этого объекта поступит #[world-credits(:value="preview.amount" exact)]. Объектов для сбора — {{ preview.count }}.
    .collection-controls
      n-button(size="small" type="primary" :disabled="disabled" @click="collect") Подтвердить сбор
      n-button(size="small" @click="reset") Отмена
</template>
<style scoped>
.child-balances { display: grid; gap: .5rem; min-width: 0; padding-block: .6rem; border-block: 1px solid var(--border); font-size: .875rem; }
.balance-row, .collection-controls { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem; }
.balance-row { justify-content: space-between; }
.balance-row > span:first-child { color: var(--text-muted); }
.collection-controls .n-button { flex: 1 0 auto; }
.child-balances small { color: var(--text-muted); }
.child-balances p { margin: 0; }
</style>
