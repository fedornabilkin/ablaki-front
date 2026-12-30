<script setup lang="ts">
import { darkTheme, ruRU, dateRuRU, NConfigProvider, NLoadingBarProvider, NDialogProvider, NNotificationProvider, NMessageProvider } from 'naive-ui';
import { faBoxArchive } from '@fortawesome/free-solid-svg-icons';
import { archiveLocation } from '@/config/pageArchive';
import NavBar from '@/components/navbar/NavBar.vue';
import MobileNav from '@/components/navbar/MobileNav.vue';
import Breadcrumbs from '@/components/Breadcrumbs.vue';
import NaiveApiRegistrar from '@/components/NaiveApiRegistrar.vue';
import { themeOverrides } from '@/theme/tokens';
import { useRoute } from 'vue-router';
import RequestState from '@/components/RequestState.vue';
const route = useRoute();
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
            router-link.archive-link(v-if="route.path !== '/archive'" :to="archiveLocation(route)")
              font-awesome-icon(:icon="faBoxArchive" aria-hidden="true")
              |  Архив страниц
            span Ablakin — каждый день!
          mobile-nav
</template>
<style scoped>
.site-footer { display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:.75rem 1.25rem; }
.archive-link { display:inline-flex; align-items:center; justify-content:center; gap:.6rem; padding:0 1rem; min-height:44px; border:1px solid var(--border); border-radius:.6rem; background:var(--bg-surface); color:var(--text); font-weight:600; }
.archive-link svg { color:var(--primary); }
.archive-link:hover { border-color:var(--primary); }
#content { scroll-margin-top: 13rem; }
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
