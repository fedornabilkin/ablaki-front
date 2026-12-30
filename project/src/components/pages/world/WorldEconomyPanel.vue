<script setup lang="ts">
import AtlasBudgetSummary from './AtlasBudgetSummary.vue';
import { budgetSource } from '@/entities/world/budgetSource';
import WorldSectionHeading from './WorldSectionHeading.vue';
import WorldChildPolicy from './WorldChildPolicy.vue';
import WorldTransferForm from './WorldTransferForm.vue';
import WorldPanel from './WorldPanel.vue';
import WorldStat from './WorldStat.vue';
import WorldActionBar, { type WorldAction } from './WorldActionBar.vue';
import WorldDisclosure from './WorldDisclosure.vue';
import AppDialog from '@/components/AppDialog.vue';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import { worldNeutralButtonTheme } from '@/entities/world/theme';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import { NAlert, NButton, NSpin } from 'naive-ui';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';
import { worldError } from '@/services/api/world';
import { useBudgetBalance, budgetRevision } from '@/store/budgets';
import { loadNodeEconomy } from '@/services/api/worldEconomy';
import WorldTreasuryPanel from './WorldTreasuryPanel.vue';
import WorldBudgetGrant from './WorldBudgetGrant.vue';
import WorldBudgetCollection from './WorldBudgetCollection.vue';
import WorldTreasuryReceipts from './WorldTreasuryReceipts.vue';
import WorldFinanceReport from './WorldFinanceReport.vue';
import WorldHelpHint from './WorldHelpHint.vue';
const props = defineProps<{ nodeId: number; revision: number; session: number; command: WorldCommandRunner; canConfigure?: boolean;
  atlas?: boolean; writable?: boolean; paymentRevision?: number;
}>();
const emit = defineEmits<{ balance: [value: string | null] }>();
const route = useRoute();
const operationForHash = () => props.atlas ? '' : route.hash === '#budget-grant' ? 'grant' : 'treasury';
const account = useBudgetBalance(() => props.session, () => props.nodeId);
const snapshot = shallowRef<Awaited<ReturnType<typeof loadNodeEconomy>> | null>(null);
const state = computed(() => snapshot.value && { ...snapshot.value,
  balances: snapshot.value.balances ? account.balances.value : null });
const error = ref(''), loading = ref(false), reading = ref(false), formKey = ref(0);
const receipt = ref<{ amount: string; recipient?: string } | null>(null);
const reportOpen = ref(!props.atlas && route.hash === '#finance-report');
const operation = ref(operationForHash());
const { busy, pending } = props.command;
const canWrite = computed(() => !props.atlas || (props.writable && state.value?.wallet_ready));
const canInvest = computed(() => canWrite.value && state.value?.can_invest);
const hasPolicy = computed(() => state.value?.balances && (state.value.unified ? state.value.childPolicy : props.canConfigure));
const actions = computed<WorldAction[]>(() => [
  ...(state.value?.unified ? [] : [{ id: 'treasury', label: 'Доходы и выплаты', icon: 'coins', hint: 'Сбор доходов и оплата обязательств объекта.' }]),
  ...(state.value?.branch && (state.value.branch.children || state.value.can_grant) ? [{ id: 'grant', label: 'Передать', icon: 'exchange-alt', hint: 'Передача бюджета дочернему объекту.' }] : []),
  ...(hasPolicy.value ? [{ id: 'policy', label: 'Правила', icon: 'cog', hint: 'Ставка для дочерних объектов.' }] : []),
].map(item => ({ ...item, active: item.id === operation.value })));
const operations = computed<WorldAction[]>(() => {
  if (!props.atlas) return actions.value;
  const data = state.value;
  if (!data?.balances) return [];
  const items: WorldAction[] = [];
  if (canInvest.value) items.push({ id: 'invest', label: 'Пополнить', icon: 'plus' });
  if (canWrite.value && data.can_grant && data.branch && (data.branch.hasRecipients || data.others.length)) items.push({ id: 'grant', label: 'Передать', icon: 'exchange-alt' });
  if (data.unified && data.children && canInvest.value) items.push({ id: 'collect', label: 'Собрать', icon: 'arrow-down' });
  if (!data.unified) items.push({ id: 'treasury', label: 'Казна', icon: 'coins' });
  if (hasPolicy.value) items.push({ id: 'policy', label: 'Правила', icon: 'cog' });
  return items.map(item => ({ ...item, active: item.id === operation.value }));
});
function select(id: string) {
  if (busy.value) return;
  if (props.atlas) { receipt.value = null; confirmed.value = false; failure.value = ''; }
  operation.value = props.atlas && operation.value === id ? '' : id;
}
const show = (id: string) => !props.atlas || operation.value === id;
const ownPending = computed(() => budgetSource(pending.value?.path ?? '') === props.nodeId);
const canVerify = computed(() => ownPending.value && canWrite.value && !reading.value && !!state.value?.balances &&
  (!pending.value?.path.endsWith('/invest') || canInvest.value));
const verifying = ref(false), confirmed = ref(false), failure = ref('');
watch(busy, (running) => {
  if (!props.atlas) return;
  if (running) { confirmed.value = false; failure.value = ''; receipt.value = null; }
  else failure.value = props.command.error.value;
});
async function verify() {
  if (!canVerify.value || busy.value || verifying.value) return;
  verifying.value = true;
  try {
    if (await props.command.retry()) {
      confirmed.value = true;
      operation.value = '';
      formKey.value++;
    }
  } finally { verifying.value = false; }
}
watch(operations, items => {
  if (props.atlas && operation.value === 'report' && state.value?.balances) return;
  if (state.value && !items.some(item => item.id === operation.value)) {
    operation.value = props.atlas ? '' : items[0]?.id ?? '';
  }
});
watch(() => route.hash, hash => { if (props.atlas) return; if (hash === '#budget-grant') operation.value = 'grant'; if (hash === '#finance-report') reportOpen.value = true; });
let generation = 0;
async function load(preserve = false) {
  const current = ++generation;
  const accept = account.begin();
  if (!preserve) snapshot.value = null;
  reading.value = true; loading.value = !state.value; error.value = '';
  try {
    const result = await loadNodeEconomy(props.nodeId, 1, true);
    if (generation !== current) return;
    accept(result.balances);
    snapshot.value = result;
    if (props.atlas) emit('balance', result.balances?.available ?? null);
  } catch (cause) {
    if (generation !== current) return;
    accept(null);
    snapshot.value = null;
    if (props.atlas) { operation.value = ''; emit('balance', null); }
    error.value = worldError(cause);
  } finally {
    if (current === generation) {
      reading.value = false; loading.value = false;
      if (!state.value?.balances) {
        reportOpen.value = false;
        receipt.value = null;
      }
    }
  }
}
watch([() => props.nodeId, () => props.session], () => {
  receipt.value = null; confirmed.value = false; failure.value = ''; formKey.value++;
  reportOpen.value = !props.atlas && route.hash === '#finance-report';
  operation.value = operationForHash();
  void load();
}, { immediate: true, flush: 'sync' });
watch([() => props.revision, () => props.paymentRevision, budgetRevision], () => { void load(true); });
async function invest(value: { amount: string; purpose: string }) {
  const node = props.nodeId, session = props.session;
  if (!canInvest.value || busy.value || pending.value) return;
  const result = await props.command.submitTransfer(node, value);
  if (result && props.nodeId === node && props.session === session) {
    receipt.value = { amount: result.amount ?? value.amount }; formKey.value++;
  }
}
onScopeDispose(() => { generation++; });
</script>
<template lang="pug">
section.world-economy(:class="{ compact: atlas }" aria-label="Финансы объекта")
  world-section-heading.finance-toolbar(v-if="!atlas" title="Финансы" icon="coins")
    n-button.finance-tool(v-if="state?.balances" :theme-overrides="worldNeutralButtonTheme" aria-label="Финансовый отчёт" title="Финансовый отчёт" @click="reportOpen = true")
      template(#icon)
        font-awesome-icon(icon="scroll" aria-hidden="true")
    n-button.finance-tool(:theme-overrides="worldNeutralButtonTheme" :loading="loading" :disabled="busy || !!pending" aria-label="Обновить счета" title="Обновить счета" @click="load(true)")
      template(#icon)
        font-awesome-icon(icon="rotate" aria-hidden="true")
  n-alert(closable v-if="error" type="error" role="alert") {{ error }}
  button.try-again(v-if="atlas && error" type="button" @click="load()") Обновить бюджет
  n-spin(v-if="loading" aria-label="Загрузка счетов")
  template(v-else-if="state")
    n-alert(closable v-if="!state.wallet_ready" type="info") Денежные операции мира ещё не открыты.
    template(v-if="atlas && state.balances")
      atlas-budget-summary(:state="state" :actions="operations" :report="operation === 'report'" :busy="busy || reading" @select="select" @refresh="load(true)")
      p(v-if="busy" role="status") Ожидаем ответ…
      template(v-else-if="pending")
        p(role="alert") {{ ownPending ? 'Результат операции пока неизвестен.' : 'Сначала проверьте предыдущую операцию в месте её выполнения.' }}
        button.try-again(v-if="canVerify" type="button" :disabled="verifying" @click="verify") Проверить результат
      p(v-else-if="failure" role="alert") {{ failure }}
      p(v-else-if="confirmed" role="status") Операция подтверждена
      world-finance-report(v-if="operation === 'report'" embedded :node-id="nodeId" :session="session")
    .world-finance-grid(v-if="state.balances")
      world-panel.finance-summary(v-if="!atlas || receipt || operation === 'collect' || operation === 'treasury'" :inset="atlas")
        template(v-if="state.unified && show('collect')")
          world-section-heading(v-if="!atlas" title="Доступно в бюджете" icon="coins" level="h3")
          .finance-available(v-if="!atlas" title="Доступно в бюджете" aria-label="Доступно в бюджете")
            world-credits(live :identity="nodeId" :value="state.balances.available" exact)
          world-stat(v-if="!atlas && Number(state.balances.reserved) > 0" label="Занято под обязательства" icon="lock")
            world-credits(live :identity="nodeId" :value="state.balances.reserved" exact)
          .finance-total(v-if="!atlas && state.branch?.children")
            span Баланс всей ветви
            world-credits(:value="state.branch.totals.get(nodeId)" exact)
          world-budget-collection(v-if="state.children" :key="nodeId" :node-id="nodeId" :balances="state.children" :writable="!!canInvest && state.wallet_ready" :command="command" @refresh="load(true)" @collected="receipt = { amount: $event }")
        template(v-else-if="!state.unified && show('treasury')")
          world-section-heading(title="Средства объекта" icon="coins" level="h3")
            world-help-hint(label="Бюджет, резерв и казна")
              p Бюджет предназначен для расходов объекта. Резерв уже нужен для обязательств. На развитие доступен остаток после резерва. Казна хранит ещё не собранные поступления; личный баланс учитывается отдельно.
              p(v-if="state.rule?.status === 'published'") Отчисления: {{ (state.rule.rate_bps ?? 0) / 100 }}% собранного дохода. Правило №{{ state.rule.revision }}.
              p(v-else) Правила отчислений и защиты казны ещё не опубликованы. Сбор дохода пока закрыт.
              p(v-if="state.treasury_enabled && state.rule?.loss") Новые поступления защищены {{ state.rule.loss.protected_seconds / 3600 }} ч. Затем каждые {{ state.rule.loss.period_seconds / 3600 }} ч теряется {{ state.rule.loss.rate_bps / 100 }}% остатка. Для прежних поступлений сохраняются их условия.
              p(v-if="!state.treasury_enabled") Казна выключена. Новые поступления сразу переходят в бюджет с сохранением отчислений.
          .finance-balances
            world-stat(label="Бюджет" icon="coins")
              world-credits(live :identity="nodeId" :exact="atlas" :value="state.balances.budget")
            world-stat(label="Резерв" icon="lock")
              world-credits(live :identity="nodeId" :exact="atlas" :value="state.balances.reserved")
            world-stat(label="Доступно" icon="check")
              world-credits(live :identity="nodeId" :exact="atlas" :value="state.balances.available")
            world-stat(v-if="state.treasury_enabled || state.balances.treasury !== '0.0000'" label="Казна" icon="box")
              world-credits(live :identity="nodeId" :exact="atlas" :value="state.balances.treasury")
          n-alert(closable v-if="state.catching_up" type="info") Расчёт потерь за прошедшее время ещё не завершён. Обновите данные немного позже, чтобы собрать казну.
          world-disclosure(v-if="state.treasury_enabled || state.balances.treasury !== '0.0000'" :open="!atlas && route.hash === '#treasury-receipts'" label="Поступления в казну" icon="scroll")
            world-treasury-receipts(:embedded="atlas" :node-id="nodeId" :session="session")
        p.finance-receipt(v-if="receipt" role="status")
          span {{ receipt.recipient ? 'Переведено · ' + receipt.recipient : 'Зачислено' }} ·
          world-credits(:value="receipt.amount" exact)
        small(v-if="!atlas && state.unified && state.rule?.parent_node_id" :title="state.rule.source === 'world' ? 'Ставка мира' : 'Ставка родителя'") {{ state.rule.parentName }} · {{ (state.rule.rate_bps ?? 0) / 100 }}%
      world-panel.finance-operations(v-if="atlas ? ['invest','grant','policy','treasury'].includes(operation) : operations.length || state.can_invest" :inset="atlas")
        template(v-if="canInvest && show('invest')")
          world-section-heading(v-if="!atlas" :title="state.branch ? 'Пополнить «' + state.branch.root.name + '»' : 'Пополнить этот объект'" icon="plus" level="h3")
          small Из личного кошелька
          world-transfer-form(:key="formKey" label="Пополнить из личного кошелька" icon="plus" :disabled="busy || !!pending" @transfer="invest")
        world-action-bar(v-if="!atlas && operations.length > 1" label="Финансовые операции" :items="operations" @select="operation = $event")
        world-treasury-panel(:embedded="atlas" v-if="!state.unified && show('treasury')" v-show="operation === 'treasury'" :treasury-enabled="state.treasury_enabled" :node-id="nodeId" :session="session" :can-collect="!!canWrite && state.can_collect" :can-pay="!!canWrite && state.can_pay" :command="command")
        world-budget-grant(v-if="show('grant') && canWrite && state.branch && (state.branch.children || state.can_grant)" :branch="state.branch" v-show="operation === 'grant'" :node-id="nodeId" :others="state.others" :session="session" :command="command" @refresh="load(true)" @paid="receipt = $event")
        world-child-policy(v-if="show('policy') && state.unified && state.childPolicy" v-show="operation === 'policy'" :node-id="nodeId" :settings="state.childPolicy" :writable="!!canInvest && state.wallet_ready" :command="command" @changed="!atlas && load(true)")
        .finance-policy(v-if="show('policy') && !state.unified && canConfigure" v-show="operation === 'policy'")
          slot
    template(v-else)
      p Детали счёта доступны владельцу объекта.
  app-dialog(v-if="!atlas && state?.balances" icon="scroll" v-model:show="reportOpen" title="Операции объекта" :style="{width: 'min(60rem, 94vw)'}")
    world-finance-report(v-if="reportOpen" :node-id="nodeId" :session="session")
</template>
<style scoped>
.world-economy { display: grid; gap: .75rem; min-width: 0; }
.finance-toolbar { padding-inline: .75rem; }
.finance-tool { min-width: 2.75rem; min-height: 2.75rem; }.finance-tool :deep(.n-button__icon) { margin-right: 0; }.finance-tool :deep(.n-button__content > span) { display: none; }
.world-finance-grid { display: grid; gap: .75rem; align-items: start; min-width: 0; }
.finance-balances { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .6rem; }
.finance-summary { display: grid; gap: .55rem; }
.finance-available { font-size: 1.5rem; font-weight: 650; }
.finance-total { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .4rem; font-size: .875rem; font-weight: 600; }
.finance-summary small, .finance-operations small, .finance-receipt { color: var(--text-muted); }
.finance-receipt { margin: 0; font-size: .85rem; }
.finance-operations > :deep(section), .finance-policy > :deep(section) { min-width: 0; }
@media(max-width: 47.99rem) { .finance-summary, .finance-operations { border-inline: 0; border-radius: 0; } }
@media(min-width: 48rem) { .world-finance-grid { grid-template-columns: minmax(16rem, 1fr) minmax(0, 1.65fr); gap: 1rem; }.finance-toolbar { padding-inline: 0; } }
@media(min-width: 64rem) { .finance-tool :deep(.n-button__content > span) { display: inline; }.finance-tool :deep(.n-button__icon) { margin-right: .4rem; } }
.compact { gap:.6rem; font-size:.9rem; overflow-wrap:anywhere; }
.compact .world-finance-grid { grid-template-columns:minmax(0,1fr); gap:.5rem; }
.compact .world-finance-grid:empty { display:none; }
.compact p { margin:0; }
.compact .finance-receipt, .compact [role=status] { color:var(--primary); }
.compact [role=alert] { color:var(--text); }
.compact :deep(.transfer-form) { display:grid; grid-template-columns:minmax(4rem, 1fr) minmax(0,1.65fr) 44px; }
.compact :deep(.transfer-form input), .compact :deep(.transfer-form button) { width:100%; min-height:44px; font-size:1rem; }
.compact :deep(.transfer-form button), .try-again { border-radius:.5rem; background:var(--primary); color:#17120e; border:0; font-weight:600; min-height:44px; }
.compact :deep(.n-button), .compact :deep(.grant-tree button), .compact :deep(input.rate) { min-height:44px; }
.compact :deep(.branch-toggle) { min-width:44px; }
.compact :deep(.branch-details) { justify-content:space-between; }
.compact :deep(.branch-details .target) { text-align:left; overflow-wrap:anywhere; }
.compact :deep(.world-credits) { max-width:100%; white-space:normal; overflow-wrap:anywhere; }
</style>
