<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue';
import { isAxiosError } from 'axios';
import { NButton } from 'naive-ui';
import { absenceGroups, sectionNames, story } from '@/entities/world/absenceStory';
import { formatExactCredits } from '@/entities/world/credits';
import { loadAbsence, readAbsence, type AbsencePage } from '@/services/api/worldAbsence';
import { phases } from '@/services/api/worldAutomation';
import { useServerClock } from '@/hooks/useServerClock';
import { worldError } from '@/services/api/world';

const props = defineProps<{ session: number; owner: number; period?: number }>();
const page = ref<AbsencePage | null>(null), expanded = ref(false), busy = ref(false), error = ref('');
const groups = computed(() => absenceGroups(page.value?.entries ?? []));
const now = useServerClock(computed(() => page.value?.character.serverTime));
const sections = ['personal', 'here', 'nearby'] as const;
const formatTime = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const date = (timestamp: number) => formatTime.format(timestamp * 1000);
let controller: AbortController | undefined;
let retry: () => void = () => {};
async function load(id?: number, cursor?: string) {
  controller?.abort();
  const request = controller = new AbortController();
  const previous = page.value;
  busy.value = true; error.value = '';
  retry = () => { void load(id, cursor); };
  try {
    const result = await loadAbsence(request.signal, id, cursor);
    if (request.signal.aborted) return;
    if (cursor && result && previous?.id === result.id) {
      if (result.total !== previous.total) { await load(id); return; }
      const known = new Set(previous.entries.map(row => row.id));
      result.entries = previous.entries.concat(result.entries.filter(row => !known.has(row.id)));
    }
    page.value = result;
    if (previous?.id !== result?.id || (!cursor && !result?.read)) expanded.value = !!result && (!result.read || id !== undefined);
  } catch (cause) {
    if (request.signal.aborted) return;
    if (isAxiosError(cause) && cause.response?.status === 404 && id === undefined) page.value = null;
    else {
      // Do not keep previously visible names after a failed permissions refresh.
      page.value = null;
      error.value = worldError(cause);
      retry = () => { void load(id); };
    }
  } finally { if (!request.signal.aborted) busy.value = false; }
}
async function acknowledge() {
  const current = page.value;
  if (!current || busy.value) return;
  controller?.abort();
  const request = controller = new AbortController();
  busy.value = true; error.value = '';
  try {
    await readAbsence(current.id, current.version, request.signal);
    if (request.signal.aborted) return;
    await load(current.id);
    if (page.value?.id === current.id && page.value.read) expanded.value = false;
  } catch (cause) {
    if (!request.signal.aborted) { error.value = worldError(cause); retry = () => { void acknowledge(); }; }
  } finally { if (!request.signal.aborted) busy.value = false; }
}
function returned() {
  if (document.visibilityState === 'visible' && props.owner) void load(page.value?.id ?? props.period);
}
watch(() => [props.owner, props.session, props.period], () => {
  controller?.abort(); page.value = null; error.value = ''; expanded.value = false;
  if (props.owner) void load(props.period);
}, { immediate: true, flush: 'sync' });
onMounted(() => { if (typeof document !== 'undefined') document.addEventListener('visibilitychange', returned); });
onScopeDispose(() => { controller?.abort(); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', returned); });
</script>
<template lang="pug">
p.muted(v-if="!page && !error && owner" role="status") {{ busy ? 'Загружаем сводку…' : 'Сводки за время отсутствия пока нет.' }}
section.absence(v-else-if="page || error" aria-label="Пока вас не было")
  h2 Пока вас не было
  p(v-if="error" role="alert") {{ error }} #[n-button(size="small" @click="retry") Повторить]
  template(v-if="page")
    p.period {{ date(page.start) }} — {{ date(page.end) }}
    n-button(size="small" :aria-expanded="expanded" @click="expanded = !expanded") {{ expanded ? 'Свернуть' : page.read ? 'Открыть прочитанную сводку' : 'Открыть сводку' }}
    template(v-if="expanded")
      p Сейчас: {{ phases[page.character.phase] || 'Ожидание' }}. Эликсиров в рюкзаке — {{ page.character.doses }}.
        span(v-if="page.character.until > now")  Доза действует до {{ date(page.character.until) }}.
      p(v-if="page.character.jobId") Рабочее место — #[router-link(:to="'/world/nodes/' + page.character.jobId") {{ page.character.job }}]#[span(v-if="page.character.employer")  ({{ page.character.employer }})].
      p(v-if="!page.total") За время отсутствия в журнале нет событий.
      template(v-for="section in sections" :key="section")
        section(v-if="groups.some(g => g.section === section)")
          h3 {{ sectionNames[section] }}
          details(v-for="group in groups.filter(g => g.section === section)" :key="group.key")
            summary
              span {{ group.day }}#[span(v-if="group.area")  · {{ group.area }}] · {{ group.title }}#[span(v-if="group.place")  · {{ group.place }}] · {{ group.rows.length }}
              small(v-if="group.totals") {{ group.totals }}
            ol
              li(v-for="row in group.rows" :key="row.id")
                time(:datetime="new Date(row.at * 1000).toISOString()") {{ date(row.at) }}
                strong(v-if="row.supplement")  · Дополнение
                p {{ story(row) }}
                p(v-if="row.homeArrived") Прибыл к месту ночлега — {{ date(row.homeArrived) }}.
                small(v-if="!row.event && row.items.length") {{ row.items.map(i => i.name + ' × ' + i.quantity).join(', ') }}
                small(v-if="row.earned && row.earned !== '0.0000'")  +{{ formatExactCredits(row.earned) }} Cr
                small(v-if="row.xp")  +{{ row.xp }} опыта
                router-link(v-if="row.node && row.kind.startsWith('world.item.')" :to="'/world/atlas/' + row.node") На карте · {{ row.place }}
                router-link(v-else-if="row.node" :to="'/world/nodes/' + row.node") {{ row.place }}
      p(v-if="page.next") Показано записей: {{ page.entries.length }} из {{ page.total }}. Итоги включают показанные записи.
      .controls
        n-button(v-if="page.next" size="small" :loading="busy" @click="load(page.id, page.next)") Показать ещё
        n-button(v-else-if="!page.read" size="small" :loading="busy" @click="acknowledge") Отметить прочитанным
    nav.controls(v-if="page.older || page.newer" aria-label="Другие периоды отсутствия")
      n-button(v-if="page.older" size="small" :disabled="busy" @click="load(page.older)") Предыдущий период
      n-button(v-if="page.newer" size="small" :disabled="busy" @click="load(page.newer)") Следующий период
</template>
<style scoped>
.absence { padding: 1rem; border: 1px solid var(--border); border-radius: .9rem; }
.absence h2, .absence h3 { margin: 0 0 .45rem; }
.absence section, .controls { margin-top: .8rem; }
.controls { display: flex; gap: .5rem; flex-wrap: wrap; }
summary { cursor: pointer; padding: .35rem 0; }
summary small, li a { display: block; }
li p { margin: .2rem 0; }
.period, time { color: var(--text-muted); }
</style>
