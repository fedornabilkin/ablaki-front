<script setup lang="ts">
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import { useRoute } from 'vue-router';
import { onScopeDispose, ref, watch } from 'vue';
import { campsite } from '@/entities/world/campAtlas';
import type { WorldNode } from '@/entities/world/types';
import { formatCredits } from '@/entities/world/credits';
import { budget, startState } from '@/services/api/simpleWorld';
import { loadNodeEconomy } from '@/services/api/worldEconomy';
const props = defineProps<{ node?: WorldNode; nodeId?: number; owner: number; session: number; revision: number }>();
const route = useRoute();
const available = ref<string | null>(null), target = ref<number | null>(null);
let generation = 0;
watch(() => [props.node?.id ?? props.nodeId, props.session, props.revision, props.owner], async (value, oldValue) => {
  const current = ++generation;
  if (!oldValue || value[0] !== oldValue[0] || value[1] !== oldValue[1] || value[3] !== oldValue[3]) {
    target.value = null; available.value = null;
  }
  if (props.node && (props.node.has_finances === false || !props.node.permissions.manage && !props.node.permissions.administer)) {
    target.value = null; available.value = null; return;
  }
  try {
    const id = props.node?.id ?? props.nodeId ?? (await startState())?.id;
    if (!id || current !== generation) return;
    target.value = id;
    const economy = await loadNodeEconomy(id, 1);
    if (current !== generation) return;
    if (economy.balances) available.value = economy.balances.available;
    else if (!props.node || props.node.owned_by_me) {
      const account = await budget(id);
      if (current === generation) available.value = account.available;
    }
  } catch { if (current === generation) available.value = null; }
}, { immediate: true });
onScopeDispose(() => { generation++; });
</script>
<template lang="pug">
router-link.hero-finances-trigger(v-if="target" :to="{ path: `/world/nodes/${target}`, query: route.path === `/world/nodes/${target}` ? route.query : {}, hash: '#finance' }" title="Открыть финансы объекта" :aria-label="available === null ? 'Открыть финансы объекта' : `Открыть финансы объекта, доступно ${formatCredits(available)} Cr`")
  span.budget-label(v-if="node && campsite(node)") Бюджет
  world-credits(v-if="available !== null" :value="available")
  font-awesome-icon(v-else icon="coins" aria-hidden="true")
</template>
<style scoped>
.budget-label { margin-right: .4rem; color: var(--text-muted); font-weight: 400; font-size: .8rem; }
@media(max-width: 24rem) { .budget-label { display: none; } }
.hero-finances-trigger { display: inline-flex; align-items: center; justify-content: center; min-width: 2.75rem; min-height: 2.75rem; padding: 0 .5rem; border-radius: var(--control-radius); background: var(--bg-surface-2); color: var(--text); font-weight: 650; }
.hero-finances-trigger:hover, .hero-finances-trigger:focus-visible { background: var(--primary-soft); }
.hero-finances-trigger :deep(svg) { color: var(--primary); }
</style>
