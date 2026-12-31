<script setup lang="ts">
import WorldTravelNotice from './WorldTravelNotice.vue';
import { computed, ref, toRef, watch } from 'vue';
import { NButton, NInputNumber, NSelect } from 'naive-ui';
import { groundState, type GroundStack, type GroundState } from '@/services/api/worldGround';
import { travelRequiredNode, worldError } from '@/services/api/world';
import { useGroundUpdates } from '@/hooks/useGroundUpdates';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';

const props = defineProps<{compact?: boolean; nodeId: number; owner: number; session: number}>();
const emit = defineEmits<{changed: []}>();
const state = ref<GroundState | null>(null), error = ref(''), notice = ref('');
const readTravelNode = ref<number | null>(null);
const travelNode = computed(() => runner.travelNode.value ?? readTravelNode.value);
const pages = ref([0]);
const selected = ref<number | null>(null), quantity = ref<number | null>(1);
const runner = useSimpleWorldCommand(computed(() => `${props.owner}.ground.${props.nodeId}`), toRef(props, 'session'));
const locked = computed(() => runner.busy.value || !!runner.pending.value);
const stack = computed(() => state.value?.backpack.find(row => row.id === selected.value));
const options = computed(() => state.value?.backpack.map(row => ({ value: row.id, label: `Ячейка ${row.slot} · ${row.name} × ${row.quantity}` })) ?? []);
function clear() {
  state.value = null; selected.value = null; error.value = ''; notice.value = ''; readTravelNode.value = null;
}
const updates = useGroundUpdates({
  node: () => props.nodeId, after: () => pages.value.at(-1) ?? 0,
  state: () => state.value, busy: () => runner.busy.value, clear,
  async read(signal, after) {
    try {
      const result = await groundState(props.nodeId, signal, after);
      if (signal.aborted) return;
      state.value = result; readTravelNode.value = null; error.value = '';
      if (!stack.value) selected.value = null;
    } catch (cause) {
      if (!signal.aborted) { clear(); error.value = worldError(cause); readTravelNode.value = travelRequiredNode(cause); }
    }
  },
});
function turnPage(next?: number) {
  if (next) pages.value.push(next);
  else if (pages.value.length > 1) pages.value.pop();
  updates.start();
}
async function act(action?: 'drop' | 'pick', row?: GroundStack, count = 1) {
  if (runner.busy.value || (row && runner.pending.value)) return;
  const current = updates.guard();
  notice.value = '';
  const result = row && action ? await runner.submit(`nodes/${props.nodeId}/ground-${action}`, {
    inventory_id: row.id, revision: row.revision, quantity: count,
  }) : await runner.retry();
  if (!current()) return;
  if (result) {
    notice.value = action === 'drop' ? 'Предмет оставлен на свалке.' : action === 'pick' ? 'Предмет в рюкзаке.' : 'Действие подтверждено.';
    emit('changed');
  }
  // Rebind after the receipt so its late wake cannot cause another GET.
  updates.start();
}
watch(selected, () => { quantity.value = 1; });
watch(() => [props.owner, props.session, props.nodeId], () => {
  clear(); pages.value = [0]; updates.start();
}, { flush: 'sync' });
</script>
<template lang="pug">
section.world-content-card.ground(v-if="compact || state?.dump || state?.items.length || pages.length > 1 || notice || error || runner.error.value || runner.pending.value")
  h3 {{ state?.dump ? 'Общественная свалка' : 'На земле' }}
  p(v-if="state && !state.items.length") Пока здесь нечего подобрать.
  .ground-row(v-for="row in state?.items" :key="row.id")
    span {{ row.name }} × {{ row.quantity }}
    n-button(size="small" :disabled="locked" @click="act('pick', row)") Подобрать 1
  .ground-row(v-if="pages.length > 1 || state?.next")
    n-button(v-if="pages.length > 1" size="small" @click="turnPage()") Предыдущие предметы
    n-button(v-if="state?.next" size="small" @click="turnPage(state.next)") Следующие предметы
  form(v-if="!compact && state?.dump && options.length" @submit.prevent="stack && quantity && act('drop', stack, quantity)")
    label Из рюкзака
      n-select(v-model:value="selected" :options="options" placeholder="Выберите предмет" :disabled="locked")
    label Количество
      n-input-number(v-model:value="quantity" :precision="0" :min="1" :max="stack?.quantity || 1" :disabled="locked || !stack")
    n-button(attr-type="submit" :disabled="locked || !stack || !quantity || quantity > stack.quantity") Оставить на свалке
  p(v-if="notice" role="status") {{ notice }}
  world-travel-notice(v-if="travelNode" :node-id="travelNode" :session="session")
  p(v-else-if="error || runner.error.value" role="alert") {{ runner.error.value || error }}
  n-button(v-if="runner.pending.value" :disabled="runner.busy.value" @click="act()") Проверить результат
</template>
<style scoped>
.ground { display: grid; gap: .75rem; }
.ground h3, .ground p { margin: 0; }
.ground-row, form { display: flex; align-items: end; gap: .75rem; flex-wrap: wrap; }
.ground-row { align-items: center; }
label { display: grid; gap: .25rem; min-width: 10rem; }
</style>
