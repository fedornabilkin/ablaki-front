<script setup lang="ts">
import WorldTravelNotice from './WorldTravelNotice.vue';
import WorldSectionHeading from './WorldSectionHeading.vue';
import WorldPanel from './WorldPanel.vue';
import WorldDisclosure from './WorldDisclosure.vue';
import WorldActionBar from './WorldActionBar.vue';
import { worldActionButtonTheme, worldNeutralButtonTheme } from '@/entities/world/theme';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { NAlert, NButton, NSelect, NCheckbox, NInputNumber, NSpin } from 'naive-ui';
import { loadMining, parseMining, type MiningState } from '@/services/api/worldMining';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { usePageVisibility } from '@/hooks/usePageVisibility';
import { useServerClock } from '@/hooks/useServerClock';
import { worldError } from '@/services/api/world';
import { formatDuration } from '@/entities/world/duration';
import { investmentAmount } from '@/entities/world/credits';
import EmploymentFields from './EmploymentFields.vue';
import WorldCredits from './WorldCredits.vue';
import WorldHelpHint from './WorldHelpHint.vue';
import WorldWorkProgress from './WorldWorkProgress.vue';
import WorldQuotaNotice from './WorldQuotaNotice.vue';
const props = withDefaults(defineProps<{ nodeId: number; owner: number; session: number; writable: boolean; active?: boolean; revision?: number }>(), { active: true });
const emit = defineEmits<{ changed: [] }>();
const state = ref<MiningState | null>(null), error = ref('');
const quota = computed(() => state.value?.quota ? {kind: 'extraction_daily', maximum: state.value.quota.maximum, remaining: state.value.quota.remaining,
  restoresAt: state.value.quota.restores_at, serverTime: state.value.server_time, grossRemaining: null} : null);
const selectedDestination = ref<'backpack' | 'mini_storage'>('backpack');
function selectDestination(value: string) { if (value === 'backpack' || value === 'mini_storage') selectedDestination.value = value; }
const storageOptions = computed(() => state.value?.output_storages ?? []);
const hasMiniStorage = computed(() => storageOptions.value.some(storage => storage.kind === 'stockpile'));
const effectiveDestination = computed(() => state.value?.output_destination ?? (state.value?.action_code && storageOptions.value.find(storage => storage.id === state.value?.output_storage_id)?.kind === 'stockpile' ? 'mini_storage' : selectedDestination.value));
const places = ref<number | null>(1);
const hireEnabled = ref(false), hireReward = ref('1'), saved = ref('');
const selectedAction = ref<string | null>(null);
const selected = computed(() => state.value?.actions?.find(action => action.code === (state.value?.action_code ?? selectedAction.value)) ?? state.value?.actions?.[0]);
const options = computed(() => state.value?.actions?.map(action => ({ value: action.code, label: action.output.map(item => `${item.name} × ${item.quantity}`).join(', ') })) ?? []);
const runner = useSimpleWorldCommand(computed(() => `${props.owner}.${props.nodeId}.mining`), computed(() => props.session));
const pendingSettings = computed(() => runner.pending.value?.path.endsWith('/settings') ?? false);
const normalizedHireReward = computed(() => { try { return investmentAmount((hireEnabled.value ? hireReward.value : state.value?.employment?.base_reward_cr ?? hireReward.value).trim().replace(',', '.')); } catch { return null; } });
const employmentBlocked = computed(() => !props.writable || !state.value?.employment?.owner || runner.busy.value || (!!runner.pending.value && !pendingSettings.value) || (!runner.pending.value && (!normalizedHireReward.value || places.value == null)));
const checking = ref(false);
const visible = usePageVisibility();
const foreground = computed(() => visible.value && props.active !== false);
const synchronizingWork = ref(false), reading = ref(false);
const serverNow = useServerClock(computed(() => state.value?.server_time));
const needsQuotaRefresh = computed(() => !state.value?.working && !state.value?.pending_quantity && state.value?.quota?.remaining === 0 && serverNow.value >= state.value.quota.restores_at);
let nextHeartbeatAt = 0;
const unavailable = computed(() => state.value?.unavailable_reason || state.value?.employment?.reason || (!state.value?.action_code ? selected.value?.unavailable_reason : null));
const actionLabel = computed(() => runner.pending.value && !runner.busy.value ? 'Повторить запрос'
  : needsQuotaRefresh.value ? 'Обновить лимит'
  : state.value?.working ? 'Приостановить добычу'
  : state.value?.pending_quantity || selected.value?.work_seconds === 0 ? 'Получить готовую партию'
  : state.value?.actions ? 'Работать над партией' : 'Добывать руду');
const actionBlocked = computed(() => !props.writable || runner.busy.value || pendingSettings.value || (needsQuotaRefresh.value && reading.value) || (!runner.pending.value && !state.value?.working && !needsQuotaRefresh.value
  && (!!unavailable.value || (!state.value?.pending_quantity && (state.value?.quota?.remaining === 0 || (!state.value?.action_code && (selected.value?.available_at ?? 0) > serverNow.value))))));
const progress = computed(() => ({ worked_seconds: state.value?.actions ? state.value.worked_seconds ?? 0 : (state.value?.worked_seconds ?? 0) % Math.max(1, state.value?.seconds_per_unit ?? 1),
  required_seconds: state.value?.action_code ? state.value.required_seconds ?? selected.value?.work_seconds ?? 1 : selected.value?.work_seconds ?? state.value?.seconds_per_unit ?? 1,
  working: !!state.value?.working, server_time: state.value?.server_time ?? 0, live_work: state.value?.live_work ?? [] }));
let generation = 0, readRevision = 0, disposed = false;
let localChange = false;
function changed() { localChange = true; emit('changed'); queueMicrotask(() => { localChange = false; }); }
async function load() {
  const current = generation, read = ++readRevision; reading.value = true;
  try {
    const result = await loadMining(props.nodeId);
    if (!disposed && current === generation && read === readRevision) {
      const previous = state.value?.employment;
      // The first offer can require a different tool. Never replace a chosen or accepted batch.
      if (!selectedAction.value && result.actions?.length) {
        selectedAction.value = result.action_code ?? result.actions.find(action =>
          !action.unavailable_reason && (action.available_at ?? 0) <= result.server_time
        )?.code ?? null;
      }
      state.value = result; error.value = '';
      synchronizingWork.value = result.working; nextHeartbeatAt = 0;
      if (!result.action_code && !result.output_storages?.some(storage => storage.kind === 'stockpile')) selectedDestination.value = 'backpack';
      if (result.employment?.owner && (!previous || previous.places !== result.employment.places || previous.enabled !== result.employment.enabled || (previous.base_reward_cr ?? previous.reward_cr) !== (result.employment.base_reward_cr ?? result.employment.reward_cr))) {
        places.value = result.employment.places ?? 1; hireEnabled.value = result.employment.enabled; hireReward.value = result.employment.base_reward_cr ?? result.employment.reward_cr;
      }
    }
  }
  catch (cause) { if (!disposed && current === generation && read === readRevision) error.value = worldError(cause); }
  finally { if (current === generation && read === readRevision) reading.value = false; }
}
async function act(action: 'start' | 'heartbeat' | 'stop', retry = false, abandon?: number) {
  if (!props.writable || runner.busy.value || (retry && pendingSettings.value) || (!retry && runner.pending.value)) return;
  if (!retry && action !== 'stop' && actionBlocked.value) return;
  if (!retry && action === 'heartbeat' && !state.value?.working && !state.value?.pending_quantity) return;
  readRevision++; reading.value = false; nextHeartbeatAt = performance.now() + 10000;
  checking.value = action === 'heartbeat' && !retry;
  const current = generation; error.value = '';
  const result = retry ? await runner.retry() : await runner.submit(`objects/${props.nodeId}/mining/${action}`, abandon ? { abandon_work_id: abandon } : action === 'start' && selected.value ? { action_code: selected.value.code, ...(selectedDestination.value === 'mini_storage' ? { output_destination: 'mini_storage' } : {}) } : {});
  if (result && !disposed && current === generation) {
    const produced = state.value?.produced_quantity;
    if (retry) {
      // The worker may have finished the batch since this receipt was saved.
      synchronizingWork.value = false;
      await load();
    } else {
      try {
        state.value = parseMining(result, props.nodeId);
        synchronizingWork.value = state.value.working;
        if (action === 'start') nextHeartbeatAt = 0;
      } catch (cause) {
        synchronizingWork.value = false;
        error.value = worldError(cause);
      }
    }
    if (!disposed && current === generation && state.value?.produced_quantity !== produced) changed();
  } else if (!disposed && current === generation) synchronizingWork.value = false;
  if (current === generation) checking.value = false;
}
async function saveEmployment(retry = false) {
  if (employmentBlocked.value || (retry && !pendingSettings.value) || (!retry && runner.pending.value)) return;
  const current = generation; saved.value = '';
  const result = retry ? await runner.retry() : await runner.submit(`objects/${props.nodeId}/mining/settings`, {enabled: hireEnabled.value, reward_cr: normalizedHireReward.value, ...(state.value?.employment?.places == null ? {} : { places: places.value })});
  if (result && !disposed && current === generation) { saved.value = 'Условия оплачиваемой работы сохранены.'; await load(); changed(); }
}
watch(() => [props.nodeId, props.session, props.owner], () => { generation++; reading.value = false; synchronizingWork.value = false; state.value = null; selectedDestination.value = 'backpack'; selectedAction.value = null; error.value = ''; saved.value = ''; if (foreground.value) void load(); }, { immediate: true });
watch(() => props.revision, () => { if (!localChange && foreground.value && (!state.value?.working || !synchronizingWork.value) && !reading.value && !runner.busy.value && !runner.pending.value) void load(); });
function checkProgress() {
  if (!foreground.value || !props.writable || !synchronizingWork.value || !state.value?.working || runner.busy.value || runner.pending.value || reading.value || performance.now() < nextHeartbeatAt) return;
  void act('heartbeat');
}
function submitAction() {
  if (runner.pending.value) void act('heartbeat', true);
  else if (needsQuotaRefresh.value) { if (!reading.value && !actionBlocked.value) void load(); }
  else void act(state.value?.working ? 'stop' : state.value?.pending_quantity ? 'heartbeat' : 'start');
}
const timer = setInterval(checkProgress, 10_000);
watch(foreground, active => { if (!active) return; if (!state.value && !reading.value) void load(); else if (synchronizingWork.value && state.value?.working) { nextHeartbeatAt = 0; checkProgress(); } });
onScopeDispose(() => { disposed = true; generation++; clearInterval(timer); });
</script>
<template lang="pug">
world-panel.mining-panel(inset aria-label="Получение ресурсов")
  world-section-heading.mining-heading(title="Получение ресурсов" icon="mountain" level="h3")
    world-help-hint(label="Как учитывается добыча")
      p Работа учитывается при открытой странице и связи с сервером; после обрыва — не более 60 секунд. Выдачу ресурсов подтверждает сервер.
      p(v-if="selected?.cooldown_seconds") Восстановление источника после получения: {{ formatDuration(selected.cooldown_seconds) }}.
      p(v-if="selected?.tools?.length === 0 && state?.employment && !state.employment.owner") Можно начать с нулевым балансом. Оплата поступит, когда партия попадёт на склад. Место и деньги проверяются при старте.
      p(v-if="selected?.tool_names?.length") Нужен исправный инструмент: {{ selected.tool_names.join(', ') }}.
      p(v-if="selected?.drilling") Работает буровая: выход ресурсов ×{{ selected.drilling.output_multiplier }}, оплата партии ×{{ selected.drilling.reward_multiplier }}. Кирка не нужна. Условия уже начатой партии сохраняются; буровая должна оставаться исправной для её завершения.
      p(v-if="selected?.experience") Опыт за партию: +{{ selected.experience }}.
      p Добыча владельца по умолчанию поступает в рюкзак. Кнопка «Мини-склад» включает автоматический выбор ближайшего мини-склада внутри объекта с местом для всей партии. Расстояние считается от центра карты. Перед выдачей место проверяется снова.
      p(v-if="!hasMiniStorage") Для хранения добычи здесь постройте мини-склад внутри объекта.
      p(v-if="state?.employment && !state.employment.owner") Добыча поступит в мини-склад объекта, оплата — на ваш личный баланс. Оплата принятой партии сохраняется при изменении условий работы.
      p Одна завершённая партия расходует одну добычу из дневного лимита, независимо от количества ресурсов в партии.
  .mining-quota(v-if="quota || !state")
    world-quota-notice(v-if="quota" :quota="quota" label="Добыч за день осталось" :server-time="state?.server_time")
    .mining-quota-loading(v-else role="status")
      n-spin(size="small")
      span Загружаем лимит добычи…
  world-travel-notice(v-if="runner.error.value && runner.travelNode.value" :node-id="runner.travelNode.value" :session="session")
  n-alert(closable v-else-if="error || runner.error.value" type="error") {{ error || runner.error.value }}
  n-button(v-if="error" size="small" :loading="reading" :disabled="reading || runner.busy.value || !!runner.pending.value" @click="load") Обновить состояние
  n-alert(v-if="saved" type="success" closable @close="saved = ''") {{ saved }}
  world-disclosure.mine-employment(v-if="state?.employment?.owner" label="Работа для других игроков" icon="users")
    employment-fields(v-model:enabled="hireEnabled" v-model:rate="hireReward" unit="За партию" :disabled="runner.busy.value || !!runner.pending.value")
      p Оплата резервируется из бюджета объекта. Для выплаты всю партию нужно доставить в ближайший мини-склад внутри объекта.
      p Работнику требуется не менее 60% здоровья и подходящий инструмент. Прочность объекта должна быть не ниже 50%.
      p(v-if="(state.employment.reward_multiplier ?? 1) > 1") Буровая умножает ставку на {{ state.employment.reward_multiplier }}.
    label(v-if="state.employment.places != null && hireEnabled")
      span Рабочие места
      n-input-number(v-model:value="places" :min="0" :max="100" :precision="0" :disabled="runner.busy.value || !!runner.pending.value")
    p(v-if="(state.employment.reward_multiplier ?? 1) > 1") Оплата партии: #[world-credits(:value="state.employment.reward_cr")].
    p.mining-unavailable(v-if="!normalizedHireReward" role="status") Укажите оплату больше нуля, не более четырёх знаков после запятой.
    n-button(:theme-overrides="worldActionButtonTheme" :loading="runner.busy.value && pendingSettings" :disabled="employmentBlocked" @click="saveEmployment(pendingSettings)") {{ pendingSettings ? 'Повторить сохранение' : 'Сохранить условия' }}
  p.mining-wage(v-if="state?.employment && !state.employment.owner")
    span(v-if="selected?.tools?.length === 0") Без инструмента ·
    |  За партию #[world-credits(:value="state.employment.accepted_reward_cr ?? state.employment.reward_cr")]
  template(v-if="state")
    p(v-if="!state.ready") Постройте буровую установку внутри шахты, чтобы начать добычу.
    template(v-else)
      template(v-if="state.actions")
        n-select(:value="selected?.code" :options="options" :disabled="state.working || !!state.action_code || runner.busy.value || !!runner.pending.value" aria-label="Ресурс для добычи" @update:value="selectedAction = $event")
        p(v-if="selected") {{ selected.output.map(item => `${item.name} × ${item.quantity}`).join(', ') }}
        p(v-if="!state.action_code && (selected?.available_at ?? 0) > serverNow") Следующая партия доступна: {{ new Date((selected?.available_at ?? 0) * 1000).toLocaleString('ru-RU') }}.
        world-action-bar(v-if="storageOptions.length" label="Куда поступит добыча" :items="[{ id: 'backpack', label: 'Рюкзак', icon: 'bag-shopping', visible: storageOptions.some(storage => storage.kind === 'backpack') }, { id: 'mini_storage', label: 'Мини-склад', icon: 'box', visible: hasMiniStorage || effectiveDestination === 'mini_storage' }].filter(item => item.visible).map(item => ({ ...item, hint: `Добыча поступит: ${item.label}.`, active: effectiveDestination === item.id, disabled: !!state.action_code || runner.busy.value || !!runner.pending.value }))" @select="selectDestination")
        n-alert(closable v-if="state.blocked_message" type="warning") {{ state.blocked_message }}. Заработанная партия сохранена.
      template(v-else)
        p Работников: {{ state.workers }}. Добыто: {{ state.produced_quantity }} ед. руды.
      p(v-if="state.pending_quantity") Ожидает выдачи: {{ state.pending_quantity }}. Освободите место в хранилище.
      p.mining-unavailable(v-if="unavailable" role="status") {{ unavailable }}
      .mining-progress(v-if="progress.required_seconds > 0")
        world-work-progress(:snapshot="progress" :identity="`${nodeId}.${state.work_id ?? state.action_code ?? 'idle'}.${state.produced_quantity}`" :syncing="runner.busy.value" @check="checkProgress")
      n-button(:theme-overrides="state.working ? worldNeutralButtonTheme : worldActionButtonTheme" :type="state.working ? 'default' : 'primary'" :loading="(runner.busy.value && !checking) || (needsQuotaRefresh && reading)" :disabled="actionBlocked" @click="submitAction")
        template(#icon)
          font-awesome-icon(:icon="state.working ? 'pause' : 'hammer'" aria-hidden="true")
        | {{ actionLabel }}
    n-button(v-if="state.can_abandon && state.work_id && !state.working" type="error" secondary :disabled="!writable || runner.busy.value || !!runner.pending.value" @click="act('stop', false, state.work_id)") Отказаться без оплаты
</template>
<style scoped>
.mining-destinations { display: flex; flex-wrap: wrap; gap: .4rem; }
.mine-employment h4 { margin: 0; }.mine-employment label { display: grid; grid-template-columns: 1fr minmax(5rem, 9rem); align-items: center; gap: .5rem; }.mine-employment :deep(.n-button) { justify-self: start; max-width: 100%; }
.mining-panel { display: grid; gap: .75rem; }.mining-panel p, .mining-panel h3 { margin: 0; }
.mining-heading { display: flex; align-items: start; justify-content: space-between; gap: .5rem; }
.mining-unavailable { color: var(--error, #d03050); font-size: .85rem; }
.mining-progress { min-height: 2.75rem; }.mining-quota-loading { display: flex; align-items: center; gap: .5rem; min-height: 3.25rem; color: var(--text-muted); font-size: .85rem; }
.mining-wage { font-size: .9rem; }
</style>
