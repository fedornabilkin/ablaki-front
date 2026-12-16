<script setup lang="ts">
import WorldSectionHeading from './WorldSectionHeading.vue';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import WorldPaymentSources from './WorldPaymentSources.vue';
import { worldActionButtonTheme } from '@/entities/world/theme';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton, NProgress } from 'naive-ui';
import { worldError } from '@/services/api/world';
import { loadWarehouse, previewWarehouseExpansion, type WarehouseState } from '@/services/api/worldWarehouse';
import { needsPersonalTopUp } from '@/entities/world/credits';
import { useWorldBudget } from '@/hooks/useWorldBudget';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
const props = defineProps<{ nodeId: number; session: number; command: WorldCommandRunner }>();
const state = shallowRef<WarehouseState | null>(null);
const { available: availableBudget, refresh: refreshBudget } = useWorldBudget(computed(() => state.value?.finance_node_id ?? null), computed(() => props.session));
const error = ref(''), loading = ref(false), topUp = ref(true); let generation = 0, disposed = false;
const locked = computed(() => loading.value || props.command.busy.value || Boolean(props.command.pending.value) || !state.value?.writable);
async function load(message = '') {
  const current = ++generation; loading.value = true; error.value = '';
  try {
    const next = await loadWarehouse(props.nodeId);
    if (!disposed && current === generation) { state.value = next; error.value = message; }
  } catch (cause) { if (!disposed && current === generation) { state.value = null; error.value = worldError(cause); } }
  finally { if (!disposed && current === generation) loading.value = false; }
}
async function preview() {
  if (locked.value || !state.value?.next_price) return;
  const input = { top_up: topUp.value && needsPersonalTopUp(state.value.next_price, availableBudget.value) };
  const current = ++generation; loading.value = true; error.value = '';
  try {
    const q = await previewWarehouseExpansion(state.value, input);
    if (disposed || current !== generation) return;
    if (!q) { await load('Условия расширения изменились. Проверьте обновлённые данные.'); return; }
    await props.command.submit(`/nodes/${props.nodeId}/warehouse-expand`, input, q);
    if (!disposed && current === generation && !props.command.pending.value && !props.command.error.value) { await load(); void refreshBudget(); }
  }
  catch (cause) { if (!disposed && current === generation) error.value = worldError(cause); }
  finally { if (!disposed && current === generation) loading.value = false; }
}
watch([() => props.nodeId, () => props.session], () => { state.value = null; void load(); }, { immediate: true });
watch(topUp, () => { generation++; loading.value = false; });
onScopeDispose(() => { disposed = true; generation++; });
</script>
<template lang="pug">
section.warehouse-panel
  world-section-heading(title="Вместимость склада" icon="box")
  n-alert(closable v-if="error" type="error") {{ error }}
  template(v-if="state")
    p Занято {{ state.used }} из {{ state.capacity }} ячеек. Максимум после расширения: {{ state.limit }}.
    n-progress(type="line" :percentage="Math.min(100, Math.round(state.used / state.capacity * 100))" :status="state.used >= state.capacity ? 'warning' : 'success'")
    n-alert(closable v-if="state.used >= state.capacity" type="warning") Склад заполнен. Заберите предметы или расширьте его перед производством.
    router-link(:to="`/world/nodes/${state.finance_node_id}#finance`") Бюджет для оплаты
    template(v-if="state.next_price")
      p Следующая ячейка: #[world-credits(:value="state.next_price")] . Каждая последующая стоит дороже.
      world-payment-sources(v-model:checked="topUp" :price="state.next_price" :available="availableBudget" :disabled="locked")
      n-button(:theme-overrides="worldActionButtonTheme" :disabled="locked" :loading="loading" @click="preview") Открыть ячейку#[world-credits(:value="state.next_price ?? '0'" cost)]
</template>
<style scoped>
.warehouse-panel { display: grid; gap: .75rem; }
</style>
