<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton, NSelect } from 'naive-ui';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import { worldError } from '@/services/api/world';
import { previewBudgetCollection, type ChildBalances, type CollectionLevel } from '@/services/api/worldEconomy';
import WorldCredits from './WorldCredits.vue';

const props = defineProps<{ nodeId: number; balances: ChildBalances; writable: boolean; command: WorldCommandRunner }>();
const emit = defineEmits<{ collected: [amount: string] }>();
const { busy, pending } = props.command;
const level = ref<CollectionLevel>(1);
const options = computed(() => [
  ...props.balances.levels.map(value => ({ value, label: `Уровень ${value}` })),
  { value: 'all', label: 'Все уровни' },
]);
const loading = ref(false), error = ref('');
const disabled = computed(() => !props.writable || busy.value || !!pending.value || props.balances.available === '0.0000');
const preview = shallowRef<Awaited<ReturnType<typeof previewBudgetCollection>> | null>(null);
let generation = 0;
function reset() {
  generation++;
  loading.value = false;
  preview.value = null;
  error.value = '';
}
watch([level, () => props.balances, () => props.writable], () => {
  reset();
  if (level.value !== 'all' && !props.balances.levels.includes(level.value)) level.value = 1;
}, { flush: 'sync' });
onScopeDispose(reset);

async function calculate() {
  if (disabled.value || loading.value) return;
  reset();
  const current = generation;
  loading.value = true;
  try {
    const result = await previewBudgetCollection(props.nodeId, level.value);
    if (current === generation) preview.value = result;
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
  if (result?.amount && current === generation) emit('collected', result.amount);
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
  .collection-controls
    n-select(v-model:value="level" size="small" :options="options" aria-label="Уровень сбора" :disabled="disabled")
    n-button(v-if="!preview" size="small" :loading="loading" :disabled="disabled" @click="calculate") Собрать
  n-alert(v-if="error" type="error") {{ error }}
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
.collection-controls .n-select { flex: 1 1 8rem; }
.child-balances p { margin: 0; }
</style>
