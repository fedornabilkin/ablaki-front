<script setup lang="ts">
import { computed } from 'vue';
import { useStore } from 'vuex';
import { useRoute } from 'vue-router';
import { activeMobileTab, guestTabs, playerTabs } from '@/config/navigation';

const store = useStore();
const route = useRoute();
const signedIn = computed(() => store.getters['auth/isAuthenticated']);
const tabs = computed(() => signedIn.value ? playerTabs : guestTabs);
const active = computed(() => activeMobileTab(route.path, signedIn.value));
</script>
<template lang="pug">
nav.mobile-nav(aria-label="Быстрые переходы")
  router-link(v-for="tab in tabs" :key="tab.to" :to="tab.to" :aria-label="tab.title" :title="tab.title" :aria-current="active === tab.to ? 'page' : undefined")
    font-awesome-icon(:icon="tab.icon" aria-hidden="true")
    span {{ tab.title }}
</template>
<style scoped lang="scss">
.mobile-nav { display: none; }
@media (max-width: 63.99rem) {
  .mobile-nav {
    display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr);
    position: fixed; inset: auto 0 0; z-index: 45;
    height: var(--mobile-nav-height); padding-bottom: env(safe-area-inset-bottom, 0px);
    background: var(--bg-surface); border-top: 1px solid var(--border);
  }
  a {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: .25rem; position: relative; font-size: .6875rem; line-height: 1.2; font-weight: 600;
    color: var(--text-muted);
    &:hover, &[aria-current=page] { color: var(--primary); }
    &[aria-current=page]::before {
      content: ''; position: absolute; top: 0; width: 2rem; height: .1875rem;
      border-radius: 0 0 .25rem .25rem; background: currentColor;
    }
    &:focus-visible { outline-offset: -.25rem; }
  }
  svg { width: 1.25rem; height: 1.125rem; }
}
@media (max-width: 21.99rem) { span { display: none; } }
</style>
