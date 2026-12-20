<script setup lang="ts">
import { darkTheme, ruRU, dateRuRU, NConfigProvider, NLoadingBarProvider, NDialogProvider, NNotificationProvider, NMessageProvider } from 'naive-ui';
import NavBar from '@/components/navbar/NavBar.vue';
import MobileNav from '@/components/navbar/MobileNav.vue';
import Breadcrumbs from '@/components/Breadcrumbs.vue';
import NaiveApiRegistrar from '@/components/NaiveApiRegistrar.vue';
import { themeOverrides } from '@/theme/tokens';
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import RequestState from '@/components/RequestState.vue';
const route = useRoute();
const showDemos = useRouter().hasRoute('node-demo');
const demoLink = computed(() => {
  if (route.meta.nodeDemo) return '/';
  return /^\/world\/nodes\/\d+\/?$/.test(route.path)
    ? { name: 'node-demo', params: { variant: 'settlement' }, query: { node: route.params.id } } : '/demo';
});
</script>
<template lang="pug">
n-config-provider(:theme="darkTheme" :theme-overrides="themeOverrides" :locale="ruRU" :date-locale="dateRuRU")
  n-loading-bar-provider
    n-dialog-provider
      n-notification-provider
        n-message-provider
          naive-api-registrar
          a.skip-link(href="#content") К содержимому
          nav-bar
          main#content(tabindex="-1")
            breadcrumbs(v-if="!route.meta.hideBreadcrumbs")
            .container.page(v-if="!route.matched.length")
              request-state(:loading="true" error="")
            router-view(v-else)
          footer.site-footer.container
            span Ablakin — каждый день!
            router-link.demo-link(v-if="showDemos" :to="demoLink")
              font-awesome-icon(:icon="route.meta.nodeDemo ? 'arrow-left' : 'map'" aria-hidden="true")
              | {{ route.meta.nodeDemo ? 'На сайт' : 'Демо' }}
          mobile-nav(v-if="!route.meta.nodeDemo")
</template>
<style scoped>
#content { scroll-margin-top: 13rem; }
.site-footer { display: flex; flex-wrap: wrap; gap: .5rem; justify-content: space-between; align-items: center; }
.demo-link { display: inline-flex; gap: .5rem; align-items: center; min-height: 2.75rem; padding: 0 .875rem; border: 1px solid var(--border); border-radius: var(--control-radius); background: var(--bg-surface); font-weight: 650; }
.demo-link:hover { background: var(--primary-soft); }
</style>
<style>
.n-modal { align-self: flex-start !important; margin: 3.5rem auto 1.5rem !important; max-height: calc(100dvh - 5rem); transform-origin: center top !important; }
.n-modal.n-card { overflow-y: auto; }
.n-modal.n-card, .n-modal.n-dialog, .n-dialog { outline: 1px solid rgba(255, 255, 255, .22); outline-offset: -1px; box-shadow: 0 .4rem 1.8rem rgba(0, 0, 0, .32), 0 2px 6px rgba(0, 0, 0, .2); }
.n-message { position: relative; overflow: hidden; padding-bottom: 12px; }
.n-message, .n-notification {
  border: 1px solid var(--primary);
  box-shadow: 0 .5rem 1.5rem rgba(0, 0, 0, .5), 0 0 .75rem var(--primary-soft) !important;
}
</style>
