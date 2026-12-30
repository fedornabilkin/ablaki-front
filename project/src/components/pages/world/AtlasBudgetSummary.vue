<script setup lang="ts">
import type { loadNodeEconomy } from '@/services/api/worldEconomy';
import type { WorldAction } from './WorldActionBar.vue';
import WorldCredits from './WorldCredits.vue';
defineProps<{
  state: Awaited<ReturnType<typeof loadNodeEconomy>>; actions: WorldAction[]; busy: boolean; report: boolean;
}>();
defineEmits<{ select: [id: string]; refresh: [] }>();
</script>
<template lang="pug">
.summary(v-if="state.balances")
  .funds
    div
      small Доступно в бюджете
      strong
        world-credits(live :identity="state.node_id" :value="state.balances.available" exact)
    button.report(type="button" aria-label="Финансовый отчёт" title="Финансовый отчёт" :aria-pressed="report" :disabled="busy" @click="$emit('select','report')")
      font-awesome-icon(icon="scroll" aria-hidden="true")
      span Отчёт
    button.reload(type="button" aria-label="Обновить счета" title="Обновить счета" :disabled="busy" @click="$emit('refresh')")
      font-awesome-icon(icon="rotate" aria-hidden="true")
  details
    summary
      span Резерв
      world-credits(live :identity="state.node_id" :value="state.balances.reserved" exact)
    .line Всего на счёте
      world-credits(live :identity="state.node_id" :value="state.balances.budget" exact)
    .line(v-if="state.branch?.children") С дочерними объектами
      world-credits(:value="state.branch.totals.get(state.node_id)" exact)
    .line(v-if="state.unified && state.rule?.parent_node_id") {{ state.rule.parentName }} · {{ (state.rule.rate_bps ?? 0) / 100 }}%
  .shortcuts(v-if="actions.length" role="group" aria-label="Финансовые операции")
    button(v-for="item in actions" type="button" :key="item.id" :aria-pressed="item.active" :disabled="busy"
      :aria-label="item.label" :title="item.hint || item.label" @click="$emit('select',item.id)")
      font-awesome-icon(:icon="item.icon" aria-hidden="true")
      span {{ item.label }}
</template>
<style scoped>
.summary { min-width:0; display:grid; gap:.3rem; }
.funds, .line { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:.35rem; }
.funds strong { display:block; font-size:clamp(1.3rem,5vw,1.55rem); font-variant-numeric:tabular-nums; }
.funds strong, .funds strong :deep(svg) { color:var(--primary); }
button { min-width:44px; min-height:44px; border:1px solid var(--border); border-radius:.65rem; background:var(--bg-surface-2); color:var(--text); cursor:pointer; font:inherit; }
.funds div { flex:1 1 7rem; min-width:0; }
.report { display:grid; justify-items:center; align-content:center; gap:.15rem; min-width:3.3rem; padding:.25rem; }
.report span { font-size:.72rem; }
button:disabled { opacity:.65; cursor:default; }
button:focus-visible, summary:focus-visible { outline:2px solid var(--primary); outline-offset:1px; }
small, details { color:var(--text-muted); font-size:.84rem; }
summary { line-height:2.75rem; cursor:pointer; }
summary .world-credits { float:right; }
.line { padding-bottom:.5rem; }
.shortcuts { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,4.1rem),1fr)); gap:.4rem; }
.shortcuts button { display:grid; justify-items:center; align-content:center; gap:.36rem; min-height:3.75rem; padding:.45rem .12rem; }
.shortcuts button span { font-size:.75rem; line-height:1.15; }
.shortcuts svg { color:var(--primary); }
button[aria-pressed=true] { border-color:var(--primary); background:var(--primary-soft); color:var(--primary); }
@media (max-width:22rem) {
  .shortcuts { gap:.25rem; }
  .shortcuts button span { font-size:.69rem; }
}
</style>
