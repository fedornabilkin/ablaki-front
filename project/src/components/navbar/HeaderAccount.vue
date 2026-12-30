<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { formatExactCredits } from '@/entities/world/credits';
import { person } from '@/services/api/portal';
import { formatAccountNumber } from '@/services/api/header';
import AnimatedNumber from '@/components/AnimatedNumber.vue';
import UserAvatar from '@/components/user/UserAvatar.vue';
import NotificationBell from './NotificationBell.vue';

defineProps<{ compact: boolean }>();
const store = useStore();
const user = computed(() => store.getters['auth/user']);
const account = computed(() => person(user.value));
const session = computed(() => store.state.auth.revision);
const ratingLabel = computed(() => 'Рейтинг: ' + formatAccountNumber(account.value.rating));
const credits = computed(() => store.getters['auth/credits'] ?? account.value.credit);
const creditLabel = computed(() => 'Кредиты: ' + formatExactCredits(credits.value));
</script>
<template lang="pug">
.account-overview(aria-label="Мой счёт")
  router-link.metric(to="/rating" :title="ratingLabel" :aria-label="ratingLabel + '. История рейтинга'")
    font-awesome-icon(icon="star" aria-hidden="true")
    animated-number(:value="account.rating" :identity="session")
  span.metric(role="group" :title="creditLabel" :aria-label="creditLabel")
    font-awesome-icon(icon="coins" aria-hidden="true")
    animated-number(money :value="credits" :identity="session")
  notification-bell
  router-link.account-login(to="/users/profile" :aria-label="'Профиль ' + user.username" :title="user.username")
    user-avatar(:user="user" picture-only :online="false" :size="compact ? 28 : 34")
    span {{ user.username }}
</template>
<style scoped lang="scss">
.account-overview, .account-login, .metric { display: flex; align-items: center; gap: .5rem; min-width: 0; }
.account-overview { justify-content: flex-end; white-space: nowrap; }
.metric, .account-login {
  min-height: 2.75rem; justify-content: center; border-radius: var(--control-radius);
  font-size: .8125rem; font-weight: 650;
}
.account-overview a:hover { background: var(--primary-soft); }
.metric { color: var(--primary); gap: .375rem; padding-inline: .5rem; }
.metric svg { flex: none; font-size: .875rem; }
.metric :deep(strong), .account-login > span { overflow: hidden; text-overflow: ellipsis; }
.account-login > span { max-width: 14rem; }
@media (max-width: 63.99rem) {
  .account-login { flex: 0 0 2.75rem; }
  .account-login > span { display: none; }
  .metric { min-width: 2.75rem; padding-inline: .25rem; }
  .account-overview :deep(.bell-button) { flex-shrink: 0; }
}
@media (max-width: 30rem) {
  .account-overview { width: 100%; gap: .25rem; }
  .metric { flex: 1 1 auto; max-width: 5.5rem; font-size: .75rem; padding-inline: 0; gap: .25rem; }
}
</style>
