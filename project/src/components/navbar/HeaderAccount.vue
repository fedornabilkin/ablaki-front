<script setup lang="ts">
import { formatCredits } from '@/entities/world/credits';
import { computed } from 'vue';
import { useStore } from 'vuex';
import { person } from '@/services/api/portal';
import { formatAccountNumber } from '@/services/api/header';
import AnimatedNumber from '@/components/AnimatedNumber.vue';
import NotificationBell from './NotificationBell.vue';
defineProps<{ compact: boolean }>();
const store = useStore();
const account = computed(() => person(store.getters['auth/user']));
const wide = computed(() => [account.value.rating, account.value.credit, account.value.balance]
  .map(formatAccountNumber).join('').length > 10);
const username = computed(() => store.getters['auth/user']?.username ?? '');
const session = computed(() => store.state.auth.revision);
</script>
<template lang="pug">
.account-overview(:class="{ compact, wide }" aria-label="Мой счёт")
  .identity-metrics
    notification-bell
    .account-metrics
      router-link.metric-link(to="/rating" title="Рейтинг" :aria-label="'Рейтинг: ' + formatAccountNumber(account.rating) + '. История рейтинга'")
        font-awesome-icon(icon="star" aria-hidden="true")
        animated-number(:value="account.rating" :identity="session")
      router-link.metric-link(to="/exchange" title="Кредиты" :aria-label="'Кредиты: ' + formatCredits(account.credit) + '. Биржа'")
        font-awesome-icon(icon="coins" aria-hidden="true")
        animated-number(:value="account.credit" :identity="session")
      router-link.metric-link(to="/balance" title="Баланс, Кг" :aria-label="'Баланс: ' + formatAccountNumber(account.balance) + ' Кг. История счёта'")
        font-awesome-icon(icon="cube" aria-hidden="true")
        animated-number(:value="account.balance" :identity="session")
    router-link.account-login(to="/users/profile") {{ username }}
</template>
<style scoped lang="scss">
.account-overview { display: flex; justify-content: flex-end; align-items: center; min-width: 0; }
.identity-metrics { display: flex; align-items: center; justify-content: flex-end; flex-wrap: nowrap; gap: .25rem .65rem; min-width: 0; margin-left: auto; }
.account-login { display: none; font-weight: 650; text-align: right; white-space: nowrap; max-width: 14rem; overflow: hidden; text-overflow: ellipsis; }
.account-metrics { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: .25rem; min-width: 0; }
.metric-link { display: inline-flex; align-items: center; gap: .25rem; white-space: nowrap; min-height: 2.75rem; padding: .25rem .35rem; border-radius: .5rem; color: var(--primary); }
.metric-link:hover { background: var(--primary-soft); }
.metric-link :deep(strong) { font-size: .8125rem; font-variant-numeric: tabular-nums; }
.metric-link svg { font-size: .75rem; }
@media (min-width: 64rem) { .metric-link { padding-inline: .4rem; } .account-login { display: inline; font-size: .8125rem; } }
@media (max-width: 47.99rem) {
  .identity-metrics { gap: .2rem; }
  .account-metrics { flex-wrap: wrap; gap: 0 .15rem; }
  .metric-link { gap: .2rem; padding-inline: .1rem; min-height: 2.75rem; white-space: nowrap; }
  .metric-link :deep(strong) { font-size: .75rem; overflow-wrap: normal; }
}
@media (max-width: 30rem) {
  .account-overview, .identity-metrics { flex: 1; }
  .wide, .wide .identity-metrics { display: contents; }
  .account-metrics { flex: 1; flex-wrap: nowrap; gap: .25rem; max-width: 9rem; }
  .wide .account-metrics { grid-column: 1 / -1; grid-row: 2; max-width: none; }
  .metric-link { flex: 1 0 auto; flex-direction: column; justify-content: center; gap: .25rem; padding-inline: 0; }
  .metric-link :deep(strong) { line-height: 1.25; }
  .wide .metric-link { flex-shrink: 1; min-width: 0; }
  .wide .metric-link :deep(strong) { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
}
</style>
