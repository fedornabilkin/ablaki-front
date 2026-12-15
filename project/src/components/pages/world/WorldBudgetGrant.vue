<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { BudgetRowsVisitor, recipientTree, type BudgetBranch, type GrantTarget } from '@/entities/world/budgetTree';
import WorldCredits from './WorldCredits.vue';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import WorldTransferForm from './WorldTransferForm.vue';
import WorldSectionHeading from './WorldSectionHeading.vue';

const props = defineProps<{ nodeId: number; session: number; targets: GrantTarget[]; branch?: BudgetBranch | null; command: WorldCommandRunner }>();
const selected = ref<number | null>(null), expanded = ref(new Set<number>());
const emit = defineEmits<{ paid: [receipt: { amount: string; recipient: string }]; refresh: [] }>();
const formKey = ref(0);
const { busy, pending } = props.command;
const eligible = computed(() => new Map(props.targets.map(target => [target.id, target])));
const root = computed(() => props.branch?.root ?? recipientTree(props.nodeId, props.targets));
const rows = computed(() => root.value.accept(new BudgetRowsVisitor(expanded.value, props.branch?.totals)));
const others = computed(() => {
  const totals = props.branch?.totals;
  return totals ? props.targets.filter(target => !totals.has(target.id)) : [];
});
const recipient = computed(() => {
  const id = selected.value;
  if (id === null || !(rows.value.some(row => row.id === id) || others.value.some(target => target.id === id))) return;
  return eligible.value.get(id);
});
watch([() => props.nodeId, () => props.session], () => { selected.value = null; expanded.value = new Set(); formKey.value++; }, { flush: 'sync' });
watch(recipient, value => { if (!value) selected.value = null; }, { flush: 'sync' });
watch(selected, () => { formKey.value++; }, { flush: 'sync' });
function toggle(id: number) { if (expanded.value.has(id)) expanded.value.delete(id); else expanded.value.add(id); }
async function transfer(value: { amount: string; purpose: string }) {
  const to = recipient.value, source = props.nodeId, session = props.session;
  if (!to || busy.value || pending.value) return;
  const result = await props.command.submitTransfer(source, { ...value, destination_node_id: to.id });
  if (source !== props.nodeId || session !== props.session || pending.value) return;
  if (!result) { emit('refresh'); return; }
  emit('paid', { amount: result.amount ?? value.amount, recipient: to.name });
  if (selected.value === to.id) formKey.value++;
}
</script>
<template lang="pug">
section.world-budget-grant#budget-grant(aria-label="Передать кредиты")
  world-section-heading(title="Дочерние объекты" icon="exchange-alt" level="h3")
  p(v-if="branch && rows.length") Баланс каждой ветви включает все вложенные объекты.
  ul.grant-tree(v-if="rows.length" aria-label="Иерархия объектов")
    li(v-for="row in rows" :key="row.id" :style="{ paddingInlineStart: `min(${row.depth * .85}rem, 24%)` }")
      button.branch-toggle(v-if="row.branch" type="button" :aria-expanded="expanded.has(row.id)" :disabled="busy || !!pending" :title="expanded.has(row.id) ? 'Свернуть' : 'Раскрыть'" :aria-label="`${expanded.has(row.id) ? 'Свернуть' : 'Раскрыть'}: ${row.name}`" @click="toggle(row.id)")
        font-awesome-icon(icon="chevron-right" aria-hidden="true")
      span.branch-space(v-else aria-hidden="true")
      .branch-details
        button.target(v-if="eligible.has(row.id)" type="button" :aria-pressed="selected === row.id" :disabled="busy || !!pending" :title="`Выбрать: ${row.name}`" @click="selected = row.id") {{ row.name }}
        span.target(v-else) {{ row.name }}
        world-credits(v-if="row.total" :value="row.total" exact)
  template(v-if="others.length")
    p Другие получатели вне этой ветви
    ul.grant-tree
      li(v-for="target in others" :key="target.id")
        button.target(type="button" :aria-pressed="selected === target.id" :disabled="busy || !!pending" @click="selected = target.id") {{ target.name }}
  p(v-if="!rows.length && !others.length") Нет объектов для перевода.
  p(v-if="targets.length") {{ recipient ? `Из бюджета объекта в «${recipient.name}»` : 'Выберите получателя для перевода из бюджета объекта.' }}
  world-transfer-form(v-if="targets.length" :key="formKey" :label="recipient ? `Передать кредиты: ${recipient.name}` : 'Выберите получателя'" icon="arrow-right" :disabled="!recipient || busy || !!pending" @transfer="transfer")
</template>
<style scoped>
.world-budget-grant { display: grid; gap: .55rem; min-width: 0; }
.grant-tree { list-style: none; margin: 0; padding: 0; }
.grant-tree li { display: flex; align-items: center; gap: .15rem; }
.grant-tree button { border: 0; border-radius: .35rem; background: transparent; color: var(--text); font: inherit; cursor: pointer; }
.branch-toggle, .branch-space { flex: 0 0 2rem; height: 2rem; }
.branch-toggle[aria-expanded="true"] svg { transform: rotate(90deg); }
.branch-details { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .25rem; }
.branch-details .world-credits { margin-inline-start: auto; font-size: .875rem; white-space: normal; overflow-wrap: anywhere; }
.target { min-width: 0; text-align: start; padding: .3rem .55rem; overflow-wrap: anywhere; min-height: 2rem; }
.grant-tree button:hover, .target[aria-pressed="true"] { background: var(--primary-soft); color: var(--primary); }
.target[aria-pressed="true"] { font-weight: 650; box-shadow: inset 2px 0 var(--primary); }
.world-budget-grant p { margin: 0; font-size: .85rem; }
</style>
