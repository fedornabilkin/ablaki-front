<script setup lang="ts">
import { formatExactCredits } from '@/entities/world/credits';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { loadAutomation, phases } from '@/services/api/worldAutomation';
import { useServerClock } from '@/hooks/useServerClock';
import { worldError } from '@/services/api/world';
import WorldCountdown from './WorldCountdown.vue';
const props = defineProps<{ session?: number }>();
const state = ref<Awaited<ReturnType<typeof loadAutomation>>>(null), error = ref('');
let generation = 0;
async function load() {
  const token = ++generation; state.value = null; error.value = '';
  try { const result = await loadAutomation(); if (token === generation) state.value = result; }
  catch (cause) { if (token === generation) error.value = worldError(cause); }
}
watch(() => props.session, load, { immediate: true });
onScopeDispose(() => { generation++; });
const now = useServerClock(computed(() => state.value?.serverTime));
const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
</script>
<template lang="pug">
section(v-if="state")
  h4 Автоматизация
  p Эликсиров в рюкзаке — {{ state.doses }}
  p(v-if="state.until > now") Доза действует ещё #[world-countdown(:until="state.until" :server-time="state.serverTime")]
  p {{ state.hint || phases[state.phase] || 'Ожидание' }}
  router-link(v-if="state.job && state.jobName" :to="`/world/nodes/${state.job}`") Рабочее место — {{ state.jobName }}
  details(v-if="state.diary.length")
    summary Журнал персонажа
    ol
      li(v-for="(entry, index) in state.diary" :key="index")
        time {{ date.format(entry.at * 1000) }}
        |  · {{ phases[entry.kind] || 'Событие персонажа' }}
        span(v-if="entry.hint")  · {{ entry.hint }}
        span(v-if="entry.quantity")  · {{ entry.quantity }} ед.
        span(v-if="entry.earned && entry.earned !== '0.0000'")  · +{{ formatExactCredits(entry.earned) }} Cr
        template(v-if="entry.node && entry.nodeName")
          |  ·&nbsp;
          router-link(:to="`/world/nodes/${entry.node}`") {{ entry.nodeName }}
p(v-else-if="error") {{ error }} #[button(type="button" @click="load") Обновить журнал]
</template>
