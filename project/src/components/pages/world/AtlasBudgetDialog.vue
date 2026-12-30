<script setup lang="ts">
import AppDialog from '@/components/AppDialog.vue';
import WorldEconomyPanel from './WorldEconomyPanel.vue';
import WorldFinancePolicy from './WorldFinancePolicy.vue';
import type { WorldNode } from '@/entities/world/types';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';

defineProps<{
  node: WorldNode; revision: number; paymentRevision?: number; session: number;
  command: WorldCommandRunner; writable: boolean;
}>();
const emit = defineEmits<{ close: []; balance: [value: string | null] }>();
</script>
<template lang="pug">
app-dialog.atlas-budget-dialog(:show="true" icon="coins" :title="'Бюджет · ' + node.label"
  :closable="!command.busy.value" :mask-closable="!command.busy.value" :close-on-esc="!command.busy.value"
  :style="{ width: 'min(29rem, calc(100vw - 1rem))' }" @update:show="!$event && !command.busy.value && emit('close')")
  world-economy-panel(atlas :revision="revision" :payment-revision="paymentRevision" :node-id="node.id" :session="session"
    :command="command" :can-configure="node.permissions.administer" :writable="writable" @balance="emit('balance', $event)")
    world-finance-policy(v-if="node.permissions.administer" :node-id="node.id" :session="session" :writable="writable" :command="command")
</template>
<style>
.atlas-budget-dialog.n-card.n-modal { max-height:calc(100dvh - 5rem); min-width:0; overflow:hidden; }
.atlas-budget-dialog.n-card > .n-card-header { padding-block:.45rem; border-bottom:1px solid var(--border); }
.atlas-budget-dialog.n-card > .n-card__content { overflow:auto; overscroll-behavior:contain; padding-block:.75rem 1rem; }
.atlas-budget-dialog .dialog-heading > svg { color:var(--primary); }
@media(max-width: 35rem) {
  .atlas-budget-dialog.n-card.n-modal { width:100% !important; max-width:100%; margin:auto 0 0 !important; max-height:calc(100dvh - 1rem); transform-origin:center bottom !important; border-radius:1rem 1rem 0 0; }
  .atlas-budget-dialog.n-card > .n-card__content { padding-bottom:calc(1rem + env(safe-area-inset-bottom)); }
}
</style>
