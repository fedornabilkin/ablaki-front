<script setup lang="ts">
import AppDialog from '@/components/AppDialog.vue';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import { worldActionButtonTheme, worldModalTheme } from '@/entities/world/theme';
import WorldCreditInput from '../WorldCreditInput.vue';
import WorldPaymentSources from '../WorldPaymentSources.vue';
import WorldHelpHint from '../WorldHelpHint.vue';
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NAlert, NButton, NCheckbox, NInput, NModal, NSpin } from 'naive-ui';
import type { Build } from '@/services/api/simpleWorld';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { creditUnits, formatCredits } from '@/entities/world/credits';
import { editableWorldName, normalizeWorldName, worldNameError } from '@/entities/world/names';
const props = defineProps<{ show: boolean; inline?: boolean; project: Build | null; name: string; owner: number; session: number; navigate?: boolean; creating?: boolean; creationError?: string; repair?: boolean; draft?: { price: string; minimumBudget?: string; budgetAvailable: string | null }; creationPending?: boolean; budgetError?: string }>();
const repairing = computed(() => props.repair || props.project?.job_kind === 'repair');
const emit = defineEmits<{ 'update:show': [value: boolean]; saved: []; 'refresh-budget': []; create: [value: { name: string; labor_budget: string; top_up: boolean }, retry: boolean] }>();
const router = useRouter(), name = ref(''), budget = ref('0'), topUp = ref(false);
const runner = useSimpleWorldCommand(computed(() => `${props.owner}.${props.project?.id}.build-settings`), computed(() => props.session));
const blocked = computed(() => runner.busy.value || !!runner.pending.value || !!props.creating);
const minimum = computed(() => props.draft?.minimumBudget ?? props.project?.minimum_labor_budget ?? '0');
const savedOffer = ref(''), hired=ref(false);
function hire(enabled:boolean) {
  hired.value=enabled;
  if (!enabled) {
    if (Number(budget.value)>0) savedOffer.value=budget.value;
    budget.value='0';
  } else budget.value=savedOffer.value || (Number(minimum.value)>0 ? minimum.value : '2');
}
const normalizedBudget = computed(() => budget.value.trim() || '0');
const helpers = computed(() => /^(0|[1-9]\d*)(\.\d{1,4})?$/.test(normalizedBudget.value) ? String(creditUnits(normalizedBudget.value) / 20000n) : '0');
const originalName = ref(''), initialInput = ref('');
const nameChanged = computed(() => name.value !== initialInput.value);
const nameError = computed(() => props.draft || nameChanged.value ? worldNameError(name.value) : '');
const valid = computed(() => (!repairing.value || !hired.value || Number(normalizedBudget.value)>0) && !nameError.value && /^(0|[1-9]\d{0,10})(\.\d{1,4})?$/.test(normalizedBudget.value) && (Number(normalizedBudget.value) === 0 || Number(normalizedBudget.value) >= Number(minimum.value)) && (props.project?.can_reduce_budget !== false || Number(normalizedBudget.value) >= Number(props.project.labor_budget)));
const available = computed(() => props.draft?.budgetAvailable ?? props.project?.budget_available ?? null);
const needsTopUp = computed(() => valid.value && available.value !== null && creditUnits(props.draft?.price ?? '0') + creditUnits(normalizedBudget.value) - creditUnits(props.project?.labor_budget ?? '0') > creditUnits(available.value));
const paymentPrice = computed(() => {
  if (!valid.value) return null;
  const delta = creditUnits(props.draft?.price ?? '0') + creditUnits(normalizedBudget.value) - creditUnits(props.project?.labor_budget ?? '0');
  const units = delta > 0n ? delta : 0n;
  return `${units / 10000n}.${String(units % 10000n).padStart(4, '0')}`;
});
watch([() => props.show, () => props.project?.id], ([show]) => {
  if (!show) return;
  originalName.value = props.name;
  initialInput.value = props.project ? editableWorldName(props.name, props.project.node_id) : '';
  name.value = initialInput.value;
  budget.value = props.project?.labor_budget ?? minimum.value;
  savedOffer.value = '';
  hired.value=Number(budget.value)>0;
  topUp.value = false;
}, { immediate: true });
async function save(retry = false) {
  if (props.draft) { if (retry || valid.value) emit('create', { name: normalizeWorldName(name.value), labor_budget: normalizedBudget.value, top_up: needsTopUp.value && topUp.value }, retry); return; }
  if (!props.project || (!retry && !valid.value)) return;
  const session = props.session, target = props.project.node_id;
  const result = retry ? await runner.retry() : await runner.submit(`builds/${props.project.id}/settings`, {
    ...(nameChanged.value ? { name: normalizeWorldName(name.value), expected_name: originalName.value } : {}),
    labor_budget: normalizedBudget.value, top_up: needsTopUp.value && topUp.value,
  });
  if (!result || props.session !== session) return;
  emit('update:show', false); emit('saved');
  if (props.navigate) await router.push({ path: `/world/nodes/${target}`, hash: '#map' });
}
</script>
<template lang="pug">
component(:is="inline ? 'section' : AppDialog" v-if="!inline || show" icon="hammer" :show="show" :title="repairing ? 'Параметры ремонта' : 'Параметры строительства'" :mask-closable="!blocked" :close-on-esc="!blocked" :closable="!blocked" :style="{ width: inline ? '100%' : 'min(54rem, 95vw)' }" @update:show="emit('update:show', $event)")
  button(v-if="inline" type="button" :disabled="blocked" aria-label="Закрыть настройки" @click="emit('update:show',false)")
    font-awesome-icon(icon="times")
  .build-creation-status(v-if="creating || (!project && !creationError && !draft)" role="status")
    n-spin(v-if="creating" size="small")
    span(v-if="creating") {{ repairing ? 'Подготавливаем ремонт…' : 'Размещаем объект…' }}
    span(v-else-if="!project && !creationError && !draft") Ожидаем подтверждение размещения.
  n-alert(closable v-if="creationError" type="error") {{ creationError }}
  n-alert(closable v-if="budgetError" type="error") {{ budgetError }}
  n-button(v-if="budgetError" :disabled="blocked" @click="emit('refresh-budget')") Повторить проверку бюджета
  .build-settings-layout
    .build-settings-form
      .build-mobile-help
        world-help-hint(:label="repairing ? 'Как нанять для ремонта' : 'Как настроить строительство'")
          p Бюджет нужен для найма. Владелец работает бесплатно; для самостоятельной стройки укажите 0.
          p(v-if="Number(minimum) > 0") Для найма от #[world-credits(:value="minimum")]. Помощников: {{ helpers }} (2 кредита на место).
          p Оплата распределяется пропорционально вкладу. Неиспользованный бюджет освобождается.
          p(v-if="repairing") Помощники получают оплату за свой вклад после завершения ремонта. После их участия отменить ремонт нельзя.
          p(v-else) При отмене возвращается 70% материалов, цена объекта не возвращается.
      .build-settings-fields
        label Название
          n-input(v-model:value="name" :placeholder="draft ? props.name + ' №…' : props.name" :status="nameError ? 'error' : undefined" :disabled="blocked" :input-props="{ 'aria-label': 'Название объекта' }")
          small.build-name-hint(v-if="nameError" role="alert") {{ nameError }}
          small.build-name-hint(v-else) До 24 символов. Пустое поле — название по шаблону с номером объекта.
        n-checkbox(v-if="repairing" :checked="hired" :disabled="blocked || project?.can_reduce_budget === false" @update:checked="hire") Нанять для ремонта
        label(v-if="!repairing || hired") {{ repairing ? 'Бюджет ремонта, кредиты' : 'Бюджет строительства, кредиты' }}
          world-credit-input.build-budget-input(v-model:value="budget" exact :disabled="blocked" :input-props="{ type: 'number', min: '0', step: '0.0001', inputmode: 'decimal', 'aria-label': repairing ? 'Бюджет ремонта' : 'Бюджет строительства' }")
      p(v-if="project?.can_reduce_budget === false") Помощники уже приняли работу. Их оплату можно увеличить.
      .build-money-summary
        p Свободный бюджет:
          world-credits(v-if="available !== null" :value="available")
          template(v-else) загружается…
        p Уже выделено строителям: #[world-credits(:value="project?.labor_budget ?? '0'")]
        p(v-if="draft && creditUnits(draft.price) > 0n") Цена объекта: #[world-credits(:value="draft.price")]
      world-payment-sources(v-model:checked="topUp" :price="paymentPrice" :available="available" :disabled="blocked || creationPending")
      n-alert(closable v-if="runner.error.value" type="error") {{ runner.error.value }}
      n-button(:theme-overrides="worldActionButtonTheme" v-if="creationPending || runner.pending.value" :disabled="blocked" @click="save(true)") Повторить запрос
      n-button(:theme-overrides="worldActionButtonTheme" v-else type="primary" :disabled="blocked || !valid || (!project && !draft) || (needsTopUp && !topUp) || (draft && available === null && Number(paymentPrice) > 0)" :loading="runner.busy.value || creating" @click="save()") Сохранить
    aside.build-instructions(v-if="repairing" aria-label="Условия ремонта")
      h3 Ремонт
      p Владелец может работать самостоятельно или нанять помощников за счёт бюджета объекта.
      p Выплата за фактическую работу поступит после завершения ремонта. Неиспользованный резерв вернётся в бюджет.
      p Если помощники уже работали, отменить ремонт нельзя. Потраченные материалы не возвращаются.
    aside.build-instructions(v-else aria-label="Условия строительства")
      h3 Как устроена стройка
      p Бюджет позволяет нанять строителей. Владелец работает бесплатно; для самостоятельной стройки укажите 0.
      p(v-if="Number(minimum) > 0") Для найма бюджет от #[world-credits(:value="minimum")]. Одновременно помощников: {{ helpers }} (2 кредита на место).
      p Можно разместить несколько проектов. Другие участники могут строить их, пока вы занимаетесь миром. Персонаж работает на одной стройке за раз.
      p Оплата пропорциональна вкладу. Неиспользованный бюджет освобождается после завершения.
      p Материалы и цена объекта учитываются отдельно. При отмене возвращается 70% материалов; цена объекта не возвращается.
</template>
<style scoped>
.build-creation-status { display: flex; align-items: center; gap: .5rem; min-height: 1.5rem; }
.build-budget-input { width: 50%; min-width: 7rem; }
.build-name-hint { color: var(--text-muted); font-size: .75rem; }
.build-settings-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; }.build-settings-form, .build-settings-fields { display: grid; gap: .85rem; }.build-settings-fields label { display: grid; gap: .4rem; min-width: 0; }.build-settings-form > .n-button { justify-self: start; }.build-money-summary p { display: flex; flex-wrap: wrap; align-items: baseline; gap: .4rem; margin: .3rem 0; }.build-settings-layout :deep(.world-credits) { margin-inline: .2em; }.build-instructions { color: var(--text-muted); font-size: .85rem; }.build-instructions h3 { margin-top: 0; color: var(--text); }.build-mobile-help { display: none; }
@media(max-width: 640px) { .build-settings-layout { grid-template-columns: 1fr; }.build-settings-form { position: relative; }.build-instructions { display: none; }.build-mobile-help { display: flex; position: absolute; right: 0; top: -.3rem; } }
</style>
