<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { NButton } from 'naive-ui';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { formatExactCredits as cr, creditUnits } from '@/entities/world/credits';
import { loadEstate } from '@/services/api/worldEstate';
import { worldError } from '@/services/api/world';
import WorldHelpHint from './WorldHelpHint.vue';
import WorldBuildPanel from './WorldBuildPanel.vue';

const props = defineProps<{ site: number; owner: number; session: number; writable: boolean; revision: number }>();
const emit = defineEmits<{ changed: [] }>();
const expanded = ref(false), confirm = ref(false), loading = ref(false), error = ref('');
const data = shallowRef<Awaited<ReturnType<typeof loadEstate>>>();
const home = ref<number>();
const runner = useSimpleWorldCommand(computed(() => props.owner + '.' + props.site + '.estate'), computed(() => props.session));
const { pending, busy } = runner;
const locked = computed(() => !props.writable || busy.value || loading.value || !!pending.value);
const next = computed(() => data.value?.parts[data.value.count]);
const labels: Record<string, string> = { 'classic-plank': 'Доски', 'classic-stone': 'Камень', 'classic-rope': 'Верёвка' };
const showCost = (v: { fee: string; goods: Record<string, number> }) =>
  [cr(v.fee) + ' Cr', ...Object.entries(v.goods).map(([item, qty]) => (labels[item] ?? item) + ' × ' + qty)].join(' · ');
let generation = 0;
async function refresh(clear = false) {
  const seq = ++generation;
  if (clear) data.value = undefined;
  confirm.value = false;
  error.value = '';
  if (!expanded.value) { loading.value = false; return; }
  loading.value = true;
  try {
    const result = await loadEstate(props.site, home.value);
    if (generation === seq) data.value = result;
  } catch (e) {
    if (generation === seq) { data.value = undefined; error.value = worldError(e); }
  } finally {
    if (generation === seq) loading.value = false;
  }
}
watch([() => props.owner, () => props.session, () => props.site], () => {
  expanded.value = false; home.value = undefined; void refresh(true);
}, { flush: 'sync' });
watch(() => props.revision, () => { if (!busy.value) void refresh(); });
onScopeDispose(() => generation++);
async function act(action?: 'part' | 'pause' | 'resume') {
  const view = data.value;
  if (busy.value || !props.writable || (action && (!view || locked.value))) return;
  const scope = [props.owner, props.site, props.session].join('.');
  confirm.value = false;
  const result = action && view ? await runner.submit('nodes/' + view.site + '/estate', {
    action, token: view.token, ...(view.house ? { home: view.house } : {}), ...(view.cell ?? {}),
  }) : await runner.retry();
  if ([props.owner, props.site, props.session].join('.') !== scope) return;
  if (!pending.value) await refresh();
  if (result) emit('changed');
}
function choose(e: Event) {
  home.value = Number((e.target as HTMLSelectElement).value);
  void refresh(true);
}
</script>
<template lang="pug">
section.estate(aria-label="Развитие стоянки")
  button.estate-open(type="button" :aria-expanded="expanded" @click="expanded = !expanded; refresh(true)")
    font-awesome-icon(icon="hammer" aria-hidden="true")
    span Дом и усадьба
    span(aria-hidden="true") {{ expanded ? '−' : '+' }}
  template(v-if="expanded")
    p(v-if="error || runner.error.value" role="alert") {{ error || runner.error.value }}
    n-button(v-if="pending" :disabled="busy || !writable" @click="act()") Проверить операцию
    small(v-if="loading && !data" role="status") Проверяем смету…
    template(v-if="data")
      header
        strong {{ data.done ? 'Усадьба готова' : (data.estate ? 'Усадьба' : 'Дом') + ' · оплачено ' + data.count + '/6' }}
        world-help-hint(label="Как оплачиваются этапы")
          p Строите самостоятельно. Для каждой части нужны материалы и деньги на стоянке. Личный баланс не списывается. После оплаты выполните работу. Будущие части не резервируются.
          p Пауза сохранит чеки и прогресс. Дом и участок остаются у вас. Титул усадьбы появится после окончания шестой части.
      progress(:value="data.seconds" :max="data.total" aria-label="Выполненная работа")
      label(v-if="data.estate && !data.count && data.homes.length > 1") Дом
        select(:value="data.house" :disabled="locked" @change="choose")
          option(v-for="h in data.homes" :key="h.id" :value="h.id") {{ h.name }}
      p(v-else-if="data.estate") {{ data.homes.find(h => h.id === data?.house)?.name }}
      p(v-if="data.cell") Ячейка для дома ({{ data.cell.x }}, {{ data.cell.y }})
      details
        summary Смета · {{ cr(data.full.fee) }} Cr
        p Всего · {{ showCost(data.full) }}
        p(v-if="data.estate") Зачтено за дом · {{ showCost(data.credited) }}
        p Оплачено по частям · {{ showCost(data.paid) }}
        p Осталось · {{ showCost(data.left) }}
        ol
          li(v-for="part in data.parts" :key="part.number") {{ part.number <= data.count ? 'Оплачено · ' : '' }}{{ showCost(part) }}
      p(v-if="data.estate && !data.verified" role="status") Расходы на дом не подтверждены чеками. Зачёта нет.
      template(v-if="!data.done")
        p(v-if="data.changed" role="status") Смета изменилась. Проверьте оставшиеся части.
        p(v-if="data.paused") Работы приостановлены
        template(v-else-if="data.working")
          p Этап {{ data.count }} · осталось {{ Math.ceil((data.end - data.seconds) / 60) }} мин работы
          world-build-panel(v-if="writable" :key="data.build" :project-id="data.build" embedded :show-result="false" :node-id="data.house" :revision="revision" :session="session" :owner="owner" @changed="refresh()")
        template(v-else-if="next && data.active")
          p Этап {{ next.number }} · {{ showCost(next) }}
          small В бюджете {{ cr(data.budget) }} Cr
          small(v-if="creditUnits(data.short) > 0n") Нужно пополнить ещё на {{ cr(data.short) }} Cr
          small(v-else-if="!data.at") Сначала придите на стоянку.
          template(v-else-if="confirm")
            p(role="status") Списать материалы этапа и {{ cr(next.fee) }} Cr из бюджета стоянки?
            n-button(type="primary" :disabled="locked" @click="act('part')") Подтвердить этап
            n-button(:disabled="locked" @click="confirm = false") Отмена
          n-button(v-else type="primary" :disabled="locked" @click="confirm = true") Оплатить этап
        n-button(v-if="data.paused" :disabled="locked" @click="act('resume')") Продолжить
        n-button(v-else-if="data.pause && !confirm" :disabled="locked" @click="act('pause')") Приостановить проект
      n-button(v-if="!confirm" size="small" :disabled="busy || loading" @click="refresh()") Сверить смету
</template>
<style scoped>
.estate { display:grid; gap:.45rem; min-width:0; overflow-wrap:anywhere; margin:.4rem 0; }
.estate-open, header { display:flex; align-items:center; gap:.55rem; text-align:left; }
.estate-open { background:transparent; border:0; color:inherit; font:inherit; cursor:pointer; min-height:42px; padding:0; }
.estate-open span:last-child { margin-left:auto; }
p,ol { margin:0; font-size:.91rem; }
ol { padding-left:1.3rem; }
progress,select { width:100%; max-width:100%; accent-color:#d49247; }
summary { cursor:pointer; padding:.25rem 0; }
.estate > * { min-width:0; }
</style>
