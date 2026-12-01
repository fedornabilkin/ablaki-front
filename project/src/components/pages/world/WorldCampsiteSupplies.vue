<script setup lang="ts">
import { worldActionButtonTheme } from '@/entities/world/theme';
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { NAlert, NButton, NSpin } from 'naive-ui';
import { loadCampsiteSupplies, previewCampsiteSupplies, type SupplyAction } from '@/services/api/worldCampsite';
import { worldError } from '@/services/api/world';
import type { WorldCommandRunner } from '@/hooks/useWorldCommand';

const props = defineProps<{ nodeId: number; session: number; command: WorldCommandRunner }>();
const state = shallowRef<Awaited<ReturnType<typeof loadCampsiteSupplies>> | null>(null);
const gatherLabel = computed(() => state.value?.gatherAvailable ? 'Собрать материалы' : 'Сегодня уже собрано');
const preview = shallowRef<Awaited<ReturnType<typeof previewCampsiteSupplies>> | null>(null);
const selected = ref<SupplyAction | null>(null), loading = ref(false), error = ref('');
let generation = 0;
async function load() {
  const current = ++generation; state.value = null; preview.value = null; selected.value = null; error.value = ''; loading.value = true;
  try { const result = await loadCampsiteSupplies(props.nodeId); if (current === generation) state.value = result; }
  catch (cause) { if (current === generation) error.value = worldError(cause); }
  finally { if (current === generation) loading.value = false; }
}
async function calculate(action: SupplyAction) {
  if (loading.value || props.command.busy.value || props.command.pending.value || !(action === 'starter' ? state.value?.starterAvailable : state.value?.gatherAvailable)) return;
  const current = ++generation; selected.value = action; preview.value = null; error.value = ''; loading.value = true;
  try {
    const result = await previewCampsiteSupplies(props.nodeId, action);
    if (current !== generation) return;
    preview.value = result;
    await props.command.submit(`/nodes/${props.nodeId}/supplies-${action}`, {}, result.quote);
    if (current === generation && !props.command.pending.value && !props.command.error.value) void load();
  }
  catch (cause) { if (current === generation) error.value = worldError(cause); }
  finally { if (current === generation) loading.value = false; }
}
watch([() => props.nodeId, () => props.session], () => { void load(); }, { immediate: true });
onScopeDispose(() => { generation++; });
const date = (value: number) => new Date(value * 1000).toLocaleString('ru-RU');
</script>
<template lang="pug">
section.world-supplies#supplies(aria-label="Материалы стоянки")
  h2 Сбор материалов
  p Стартовый набор доступен один раз. Конечное снабжение убывает с каждым сбором; постройка добычи исключает соответствующий ресурс.
  n-button(:theme-overrides="worldActionButtonTheme" size="small" circle title="Обновить материалы стоянки" aria-label="Обновить материалы стоянки" :loading="loading" :disabled="loading || command.busy.value || Boolean(command.pending.value)" @click="load")
    template(#icon)
      font-awesome-icon(icon="rotate" aria-hidden="true")
  n-alert(closable v-if="error" type="error" role="alert") {{ error }}
  n-spin(v-if="loading" aria-label="Загрузка материалов")
  template(v-else-if="state")
    .supply-actions
      n-button(:theme-overrides="worldActionButtonTheme" :disabled="!state.starterAvailable || command.busy.value || Boolean(command.pending.value)" @click="calculate('starter')") {{ state.starterAvailable ? 'Получить набор' : 'Стартовый набор получен' }}
      n-button(v-if="!state.gatherExhausted" :theme-overrides="worldActionButtonTheme" :aria-label="gatherLabel" :title="gatherLabel" :disabled="!state.gatherAvailable || command.busy.value || Boolean(command.pending.value)" @click="calculate('gather')")
        template(#icon)
          font-awesome-icon(:icon="state.gatherAvailable ? 'cubes' : 'check'" aria-hidden="true")
        span(v-if="state.gatherRemaining != null && state.gatherLimit != null") {{ state.gatherRemaining }} / {{ state.gatherLimit }}
    p(v-if="!state.gatherAvailable && !state.gatherExhausted") Следующий сбор: {{ date(state.gatherAvailableAt) }}.
    p(v-if="state.gatherExhausted") Снабжение завершено. Используйте добычу; новые выдачи появятся только для новых предметов каталога.
    section.supply-quote(v-if="preview && selected" aria-live="polite")
      h3 {{ selected === 'starter' ? 'Стартовый набор' : 'Сегодняшний сбор' }}
      p(v-if="preview.efficiency < 10000") Эффективность сбора: {{ preview.efficiency / 100 }}% с учётом здоровья.
      ul
        li(v-for="item in preview.items" :key="item.id") {{ item.name || `Материал №${item.id}` }} · {{ item.quantity }} шт.
</template>
<style scoped>
.world-supplies { display: grid; gap: .75rem; padding: 1rem; border: 1px solid var(--border); border-radius: .6rem; background: var(--bg-surface); }
.supply-actions { display: flex; flex-wrap: wrap; gap: .75rem; }
.supply-quote { display: grid; gap: .5rem; padding: 1rem; border: 1px solid var(--primary); border-radius: .5rem; }
.supply-quote ul { margin: 0; padding-left: 1.5rem; }
</style>
