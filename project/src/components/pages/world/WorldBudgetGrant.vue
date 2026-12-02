<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { GrantTarget } from '@/services/api/worldEconomy';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import WorldTransferForm from './WorldTransferForm.vue';
import WorldSectionHeading from './WorldSectionHeading.vue';

const props = defineProps<{ nodeId: number; session: number; targets: GrantTarget[]; command: WorldCommandRunner }>();
const selected = ref<number | null>(null), expanded = ref(new Set<number>());
const emit = defineEmits<{ paid: [receipt: { amount: string; recipient: string }] }>();
const formKey = ref(0);
const { busy, pending } = props.command;
const rows = computed(() => {
  const children = new Map<number | null, GrantTarget[]>();
  for (const target of props.targets) {
    const siblings = children.get(target.parent_id);
    if (siblings) siblings.push(target); else children.set(target.parent_id, [target]);
  }
  const visible: { target: GrantTarget; depth: number; branch: boolean }[] = [];
  function visit(parent: number | null, depth: number) {
    for (const target of children.get(parent) ?? []) {
      visible.push({ target, depth, branch: children.has(target.id) });
      if (expanded.value.has(target.id)) visit(target.id, depth + 1);
    }
  }
  visit(null, 0);
  return visible;
});
const recipient = computed(() => rows.value.find(row => row.target.id === selected.value)?.target);
watch([() => props.nodeId, () => props.session], () => { selected.value = null; expanded.value = new Set(); formKey.value++; }, { flush: 'sync' });
watch(rows, () => { if (!recipient.value) selected.value = null; }, { flush: 'sync' });
function toggle(id: number) { if (expanded.value.has(id)) expanded.value.delete(id); else expanded.value.add(id); }
async function transfer(value: { amount: string; purpose: string }) {
  const to = recipient.value, source = props.nodeId, session = props.session;
  if (!to || busy.value || pending.value) return;
  const result = await props.command.submitTransfer(source, { ...value, destination_node_id: to.id });
  if (result && source === props.nodeId && session === props.session) {
    emit('paid', { amount: value.amount, recipient: to.name }); formKey.value++;
  }
}
</script>
<template lang="pug">
section.world-budget-grant#budget-grant(aria-label="Передать кредиты")
  world-section-heading(title="Получатель" icon="exchange-alt" level="h3")
  ul.grant-tree(v-if="rows.length" aria-label="Объекты для перевода")
    li(v-for="row in rows" :key="row.target.id" :style="{ paddingInlineStart: `${row.depth * .85}rem` }")
      button.branch-toggle(v-if="row.branch" type="button" :aria-expanded="expanded.has(row.target.id)" :disabled="busy || !!pending" :title="expanded.has(row.target.id) ? 'Свернуть' : 'Раскрыть'" :aria-label="`${expanded.has(row.target.id) ? 'Свернуть' : 'Раскрыть'}: ${row.target.name}`" @click="toggle(row.target.id)")
        font-awesome-icon(icon="chevron-right" aria-hidden="true")
      span.branch-space(v-else aria-hidden="true")
      button.target(type="button" :aria-pressed="selected === row.target.id" :disabled="busy || !!pending" :title="`Выбрать: ${row.target.name}`" @click="selected = row.target.id") {{ row.target.name }}
  p(v-else) Нет объектов для перевода.
  world-transfer-form(v-if="rows.length" :key="formKey" :label="recipient ? `Передать кредиты: ${recipient.name}` : 'Выберите получателя'" icon="arrow-right" :disabled="!recipient || busy || !!pending" @transfer="transfer")
</template>
<style scoped>
.world-budget-grant { display: grid; gap: .55rem; min-width: 0; }
.grant-tree { list-style: none; margin: 0; padding: 0; }
.grant-tree li { display: flex; align-items: center; gap: .15rem; }
.grant-tree button { border: 0; border-radius: .35rem; background: transparent; color: var(--text); font: inherit; cursor: pointer; }
.branch-toggle, .branch-space { flex: 0 0 2rem; height: 2rem; }
.branch-toggle[aria-expanded="true"] svg { transform: rotate(90deg); }
.target { text-align: start; padding: .3rem .55rem; overflow-wrap: anywhere; min-height: 2rem; }
.grant-tree button:hover, .target[aria-pressed="true"] { background: var(--primary-soft); color: var(--primary); }
.target[aria-pressed="true"] { font-weight: 650; box-shadow: inset 2px 0 var(--primary); }
.world-budget-grant p { margin: 0; font-size: .85rem; }
</style>
