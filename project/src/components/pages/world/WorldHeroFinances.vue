<script setup lang="ts">
import { canViewBudget } from '@/entities/world/nodeLayout';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import { useRoute } from 'vue-router';
import { defineAsyncComponent, onScopeDispose, ref, watch } from 'vue';
import type { WorldNode } from '@/entities/world/types';
import { formatCredits, formatExactCredits } from '@/entities/world/credits';
import { startState } from '@/services/api/simpleWorld';
import { useBudgetBalance, budgetRevision } from '@/store/budgets';
import { loadNodeEconomy } from '@/services/api/worldEconomy';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
const AtlasBudgetDialog = defineAsyncComponent(() => import('./AtlasBudgetDialog.vue'));
const props = defineProps<{
  node?: WorldNode; nodeId?: number; owner: number; session: number; revision: number;
  atlasCommand?: WorldCommandRunner; paymentRevision?: number; writable?: boolean; disabled?: boolean;
}>();
const open = ref(false), failed = ref(false), refresh = ref(0);
let needsBalance = false;
function balance(value: string | null) {
  needsBalance = false;
  if (value !== null) target.value = props.node?.id ?? target.value;
  failed.value = value === null;
}
const route = useRoute();
const target = ref<number | null>(null), resolved = ref<number | null>(null);
const { begin, available } = useBudgetBalance(() => props.session, () => resolved.value);
let generation = 0;
watch(() => [props.node?.id ?? props.nodeId, props.session, props.revision, props.owner,
  props.node ? canViewBudget(props.node) : undefined, props.paymentRevision, refresh.value, budgetRevision.value] as const, async (value, oldValue) => {
  const current = ++generation;
  if (!oldValue || value[0] !== oldValue[0] || value[1] !== oldValue[1] || value[3] !== oldValue[3] || value[4] !== oldValue[4]) {
    needsBalance = false; open.value = false; failed.value = false; target.value = null; resolved.value = null;
  }
  if (value[4] === false || !props.owner) return;
  // While mounted, the panel owns the read. If closed before it returns, refresh the header.
  if (open.value) { needsBalance = true; return; }
  needsBalance = false;
  try {
    const id = props.node?.id ?? props.nodeId ?? (await startState())?.id;
    if (!id || current !== generation) return;
    resolved.value = id;
    const accept = begin();
    const economy = await loadNodeEconomy(id, 1);
    if (current !== generation) return;
    failed.value = false;
    accept(economy.balances);
    if (!economy.balances) { target.value = null; resolved.value = null; return; }
    target.value = id;
  } catch {
    if (current === generation) { target.value = null; begin()(null); balance(null); }
  }
}, { immediate: true });
watch(open, visible => {
  if (visible) { generation++; needsBalance = true; }
  else if (needsBalance) refresh.value++;
}, { flush: 'sync' });
onScopeDispose(() => { generation++; });
</script>
<template lang="pug">
template(v-if="atlasCommand && node")
  button.hero-finances-trigger(v-if="target || failed" type="button" aria-haspopup="dialog" :aria-expanded="open" :disabled="disabled"
    :aria-label="available === null ? 'Обновить бюджет объекта' : 'Бюджет объекта, доступно ' + formatExactCredits(available) + ' Cr'"
    title="Бюджет объекта" @click="open = true")
    world-credits(live :identity="target" v-if="available !== null" :value="available" exact)
    font-awesome-icon(v-else icon="rotate" aria-hidden="true")
  atlas-budget-dialog(v-if="open" :node="node" :session="session" :revision="revision" :payment-revision="paymentRevision"
    :command="atlasCommand" :writable="!!writable" @balance="balance" @close="open = false")
router-link.hero-finances-trigger(v-else-if="target" :to="{ path: `/world/nodes/${target}`, query: route.path === `/world/nodes/${target}` ? route.query : {}, hash: '#finance' }" title="Открыть финансы объекта" :aria-label="available === null ? 'Открыть финансы объекта' : `Открыть финансы объекта, доступно ${formatCredits(available)} Cr`")
  world-credits(live :identity="target" v-if="available !== null" :value="available")
  font-awesome-icon(v-else icon="coins" aria-hidden="true")
</template>
<style scoped>
button.hero-finances-trigger { cursor: pointer; border: 0; font: inherit; }
.hero-finances-trigger { display: inline-flex; align-items: center; justify-content: center; min-width: 2.75rem; min-height: 2.75rem; padding: 0 .5rem; border-radius: var(--control-radius); background: var(--bg-surface-2); color: var(--text); font-weight: 650; }
.hero-finances-trigger:hover, .hero-finances-trigger:focus-visible { background: var(--primary-soft); }
.hero-finances-trigger :deep(svg) { color: var(--primary); }
</style>
