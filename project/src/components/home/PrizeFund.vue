<script setup lang="ts">
import AppPopover from '@/components/AppPopover.vue';
import WorldCredits from '@/components/pages/world/WorldCredits.vue';
import { formatCredits } from '@/entities/world/credits';
import { computed } from 'vue';
import { useStore } from 'vuex';
import { NButton, NCard } from 'naive-ui';
import RequestState from '@/components/RequestState.vue';
import { usePageRequest } from '@/hooks/usePageRequest';
import { prizeFund, type PrizeFund } from '@/services/api/homeActivity';
import { person } from '@/services/api/portal';
import { useDailyRewards } from '@/hooks/useDailyRewards';
const store = useStore();
const authenticated = computed(() => !!store.getters['auth/isAuthenticated']);
const accountVersion = computed(() => `${store.state.auth.revision}:${person(store.getters['auth/user']).rating}`);
const { data, loading, error, refresh } = usePageRequest(() => prizeFund(authenticated.value), null as PrizeFund | null, [accountVersion, authenticated]);
const { available, claiming, claim } = useDailyRewards();
const canClaim = computed(() => available.data.value.items.some(item => item.id === 'bonus'));
const credits = formatCredits;
</script>
<template lang="pug">
n-card.prize-fund
  template(#header)
    h2.section-title
      font-awesome-icon(icon="trophy" aria-hidden="true")
      | Призовой фонд
  template(#header-extra)
    app-popover(trigger="click" :width="300")
      template(#trigger)
        n-button(quaternary aria-label="Как рассчитывается призовой фонд")
          font-awesome-icon(icon="question-circle" aria-hidden="true")
      p Фонд на сегодня — кредитные комиссии за вчера, на завтра — комиссии за сегодня. Сутки считаются по московскому времени.
      p Доля зависит от вашего рейтинга относительно суммы положительных рейтингов и округляется вверх. Завтрашний фонд меняется в течение дня.
      p Это прогноз; ежедневный бонус пока составляет #[world-credits(value="1")].
  request-state(:loading="loading" :error="error" :empty="!data" @retry="refresh")
    .fund-days(v-if="data")
      .fund-day
        h3 Сегодня
        strong.fund-amount(:title="'Фонд сегодня: ' + credits(data.today) + ' кредиты'") #[world-credits(:value="data.today")]
        p(v-if="data.user_today !== null" title="Ваша расчётная доля фонда")
          font-awesome-icon(icon="user" aria-hidden="true")
          |  #[world-credits(:value="data.user_today")]
        n-button(v-if="canClaim" type="primary" size="small" :loading="claiming === 'bonus'" :disabled="claiming !== null" @click="claim('bonus')") Получить приз · #[world-credits(value="1")]
        n-button(v-else-if="available.error.value && authenticated" size="small" @click="available.refresh") Повторить
        small.muted(v-else-if="authenticated && !available.loading.value") Приз получен
      .fund-day
        h3 Завтра
        strong.fund-amount(:title="'Накоплено на завтра: ' + credits(data.tomorrow) + ' кредиты'") #[world-credits(:value="data.tomorrow")]
        p(v-if="data.user_tomorrow !== null" title="Ваш потенциальный приз из завтрашнего фонда")
          font-awesome-icon(icon="user" aria-hidden="true")
          |  ≈ #[world-credits(:value="data.user_tomorrow")]
    p(v-if="!authenticated")
      router-link(:to="{ path: '/users/login', query: { redirect: '/' } }") Войдите, чтобы увидеть свою долю.
</template>
<style scoped>
.fund-days { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; padding-block: 1rem .5rem; }
.fund-day + .fund-day { border-left: 1px solid var(--border); padding-left: .75rem; }
.fund-day h3 { font-size: .875rem; font-weight: 500; color: var(--text-muted); }
.fund-day { min-width: 0; overflow-wrap: anywhere; }
.fund-day :deep(button) { max-width: 100%; height: auto; min-height: 2.75rem; white-space: normal; }
.fund-amount { display: block; color: var(--primary); font-size: clamp(1rem, 3vw, 1.6rem); margin-bottom: .5rem; font-variant-numeric: tabular-nums; }
</style>
