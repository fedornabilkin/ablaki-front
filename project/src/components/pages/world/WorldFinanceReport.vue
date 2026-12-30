<script setup lang="ts">
import { budgetRevision } from '@/store/budgets';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import { worldActionButtonTheme } from '@/entities/world/theme';
import { formatCredits } from '@/entities/world/credits';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton, NSpin } from 'naive-ui';
import ListFilters from '@/components/ListFilters.vue';
import PagePager from '@/components/PagePager.vue';
import { useListQuery } from '@/hooks/useListQuery';
import { financeDirections, financeKinds, loadFinanceReport } from '@/services/api/worldFinanceReport';
import { worldError } from '@/services/api/world';
import WorldHelpHint from './WorldHelpHint.vue';
const props = defineProps<{ nodeId: number; session: number; embedded?: boolean }>();
const list = useListQuery({ kind: '', direction: '' }, { prefix: 'finance', local: props.embedded }), { page, search, filters } = list;
const params = computed(() => ({ page: page.value, q: list.params.value.q || '', kind: filters.value.kind || 'all', direction: filters.value.direction || 'all' }));
const filterFields = [
  { key: 'kind', label: 'Вид операции', options: [{ value: '', label: 'Все' }, ...Object.entries(financeKinds).map(([value, label]) => ({ value, label })), { value: 'other', label: 'Другие виды' }] },
  { key: 'direction', label: 'Движение средств', options: [{ value: '', label: 'Все' }, ...Object.entries(financeDirections).map(([value, label]) => ({ value, label }))] },
];
const state = shallowRef<Awaited<ReturnType<typeof loadFinanceReport>> | null>(null), loading = ref(false), error = ref('');
const roles = { budget: 'Бюджет', treasury: 'Архив казны' };
let generation = 0, disposed = false;
async function load() {
  const current = ++generation; state.value = null; loading.value = true; error.value = '';
  try { const result = await loadFinanceReport(props.nodeId, params.value); if (!disposed && current === generation) state.value = result; }
  catch (cause) { if (!disposed && current === generation) error.value = worldError(cause); }
  finally { if (!disposed && current === generation) loading.value = false; }
}
watch([budgetRevision, () => props.nodeId, () => props.session, params], load, { immediate: true, flush: 'sync' });
const date = (timestamp: number) => new Date(timestamp * 1000).toLocaleString('ru-RU');
const kindLabel = (kind: string) => Object.prototype.hasOwnProperty.call(financeKinds, kind) ? financeKinds[kind] : 'Другой вид операции';
onScopeDispose(() => { disposed = true; generation++; });
</script>
<template lang="pug">
section.world-finance-report#finance-report(:class="{ embedded }")
  .report-heading(v-if="!embedded")
    h3 Финансовый отчёт объекта
    world-help-hint(label="Что показывает финансовый отчёт")
      p Отчёт показывает историю этого объекта. Поиск и фильтры применяются к журналу операций.
      p В журнале видны доходы объекта, отчисления родителю и расходы на развитие.
  .report-heading(v-if="embedded")
    strong Журнал операций
    n-button(aria-label="Обновить отчёт" title="Обновить отчёт" :loading="loading" @click="load")
      font-awesome-icon(icon="rotate" aria-hidden="true")
  n-button(v-else :theme-overrides="worldActionButtonTheme" :loading="loading" @click="load") Обновить отчёт
  n-alert(closable v-if="error" type="error" role="alert") {{ error }}
  component(:is="embedded ? 'details' : 'div'" v-if="state" class="report-totals")
    summary(v-if="embedded") Итоги и сверка баланса
    p Снимок на {{ date(state.now) }}. Поиск и фильтры ниже меняют только журнал операций.
    h4 Движение средств за всё время
    dl.flows
      template(v-for="flow in state.flows.filter(flow => Number(flow.amount))" :key="flow.key")
        dt {{ flow.label }}
        dd #[world-credits(:exact="embedded" :value="flow.amount")]
    h4 Остатки и сверка с журналом
    article(v-for="account in state.balances.filter(account => account.role === 'budget' || Number(account.amount) || !account.matches)" :key="account.role")
      h5 {{ roles[account.role] }}
      p Остаток #[world-credits(live :identity="nodeId" :exact="embedded" :value="account.amount")]  · резерв #[world-credits(live :identity="nodeId" :exact="embedded" :value="account.reserved")]  · доступно #[world-credits(live :identity="nodeId" :exact="embedded" :value="account.available")]
      p(v-if="account.matches") Остаток совпадает с журналом поступлений и списаний.
      n-alert(closable v-else type="warning") По журналу: #[world-credits(live :identity="nodeId" :exact="embedded" :value="account.ledgerBalance")] . Остаток счёта отличается — требуется сверка администрацией. Отчёт не исправляет деньги автоматически.
  h4(v-if="!embedded") Журнал операций
  component(:is="embedded ? 'details' : 'div'" class="report-filters")
    summary(v-if="embedded") {{ search || filters.kind || filters.direction ? 'Поиск и фильтры · выбраны' : 'Поиск и фильтры' }}
    list-filters(v-model:search="search" v-model:values="filters" :filters="filterFields" :loading="loading" placeholder="Поиск по назначению операции" @reset="list.reset")
  n-spin(v-if="loading" aria-label="Загрузка финансового отчёта")
  template(v-else-if="state")
    p(v-if="!state.items.length") По выбранным условиям операций нет.
    article.entry(v-for="item in state.items" :key="item.id")
      h5 {{ financeDirections[item.direction] }} · #[world-credits(:exact="embedded" :value="item.amount")]
      p {{ kindLabel(item.kind) }} · №{{ item.id }} · {{ date(item.at) }}
      p {{ item.source ? roles[item.source] : 'Внешний источник' }} → {{ item.destination ? roles[item.destination] : 'Внешний получатель' }}
      p {{ item.purpose }}
    page-pager(:local="embedded" v-model:page="page" query-prefix="finance" :result="state")
</template>
<style scoped>
.report-heading { display: flex; align-items: start; justify-content: space-between; gap: .6rem; }.report-heading h3 { margin: 0; }
.world-finance-report { display: grid; gap: .75rem; min-width: 0; }
.flows { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5rem 1rem; }
dd { margin: 0; overflow-wrap: anywhere; }
article { border: 1px solid var(--border); border-radius: .4rem; padding: .75rem; overflow-wrap: anywhere; }
@media (max-width: 480px) { .flows { grid-template-columns: minmax(0, 1fr); } dd { margin-bottom: .5rem; } }
.embedded { gap:.4rem; overflow-wrap:anywhere; }
.embedded :is(h4,h5,p) { margin:0; }
.embedded :is(p, .entry) { font-size:.83rem; }
.embedded summary { cursor:pointer; padding:.7rem 0; min-height:44px; color:var(--text-muted); }
.embedded .report-heading { align-items:center; }
.embedded .entry { display:grid; gap:.3rem; }
.embedded .entry h5 { font-size:.97rem; }
.report-totals:not(details) { display:contents; }
</style>
