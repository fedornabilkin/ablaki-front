<script setup lang="ts">
import AtlasObjectDialog from './AtlasObjectDialog.vue';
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
atlas-object-dialog.atlas-budget-dialog(icon="coins" :title="'Бюджет · ' + node.label" :locked="command.busy.value" @close="emit('close')")
  world-economy-panel(atlas :revision="revision" :payment-revision="paymentRevision" :node-id="node.id" :session="session"
    :command="command" :can-configure="node.permissions.administer" :writable="writable" @balance="emit('balance', $event)")
    world-finance-policy(v-if="node.permissions.administer" :node-id="node.id" :session="session" :writable="writable" :command="command")
</template>
