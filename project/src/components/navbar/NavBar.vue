<script setup lang="ts">
import { computed, ref, watch, onMounted, onScopeDispose } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from 'vuex';
import { NButton } from 'naive-ui';
import { faUserPlus } from '@fortawesome/free-solid-svg-icons';
import { faTelegram } from '@fortawesome/free-brands-svg-icons';
import { navigation, activeNavigation, activeMobileTab, playerTabs } from '@/config/navigation';
import { telegramSettings } from '@/services/api/telegramChannel';
import HeaderAccount from './HeaderAccount.vue';
import DailyRewards from './DailyRewards.vue';
import OnlineUsers from './OnlineUsers.vue';
const store = useStore();
const route = useRoute();
const user = computed(() => store.getters['auth/user']);
const guest = computed(() => ['guest', 'error'].includes(store.getters['auth/authStatus']) && !user.value);
const links = computed(() => navigation.filter(link => !link.account || user.value));
const activeSection = computed(() => activeNavigation(route.path));
const worldSection = computed(() => route.path === '/world' || route.path.startsWith('/world/'));
const atlas = computed(() => user.value && (route.path === '/' || route.path.startsWith('/world/atlas/') || playerTabs.some(tab => tab.to === route.path)));
const menuOpen = ref(false);
const menuToggle = ref<HTMLButtonElement>();
watch(() => route.fullPath, () => { menuOpen.value = false; });
function closeMenu() {
  if (!menuOpen.value) return;
  menuOpen.value = false;
  menuToggle.value?.focus();
}
function dismissOutside(event: Event) {
  if (menuOpen.value && !header.value?.contains(event.target as Node)) menuOpen.value = false;
}
const scrolled = ref(false);
const compact = computed(() => (route.path === '/' && !user.value) || scrolled.value);
const header = ref<HTMLElement>();
let headerObserver: ResizeObserver | undefined;
function updateCompact() {
  if (menuOpen.value) return;
  const trail = (atlas.value || route.path === '/') && document.querySelector('[data-atlas-trail]');
  if (trail && header.value) {
    // Both edges move by the same amount when the sticky bar changes height.
    const visible = trail.getBoundingClientRect().bottom - header.value.getBoundingClientRect().bottom;
    if (window.scrollY <= 0 || visible > 12) scrolled.value = false;
    else if (visible <= .5) scrolled.value = true;
    return;
  }
  // Other pages do not have an atlas trail.
  if (!scrolled.value && window.scrollY > 160) scrolled.value = true;
  else if (scrolled.value && window.scrollY < 24) scrolled.value = false;
}
watch([atlas, menuOpen], updateCompact, { flush: 'post' });
const channelUrl = ref<string | null>(null);
onMounted(() => {
  void telegramSettings().then(settings => { channelUrl.value = settings.channel; }).catch(() => { channelUrl.value = null; });
  window.addEventListener('resize', updateCompact);
  updateCompact(); window.addEventListener('scroll', updateCompact, { passive: true });
  document.addEventListener('pointerdown', dismissOutside);
  document.addEventListener('focusin', dismissOutside);
  const measure = () => {
    document.documentElement.style.setProperty('--site-header-height', `${header.value?.getBoundingClientRect().height || 0}px`);
    updateCompact();
  };
  measure(); headerObserver = new ResizeObserver(measure);
  if (header.value) headerObserver.observe(header.value);
  // Also handle restored scroll positions when the asynchronous atlas mounts.
  if (document.body) headerObserver.observe(document.body);
});
onScopeDispose(() => {
  window.removeEventListener('resize', updateCompact);
  window.removeEventListener('scroll', updateCompact);
  document.removeEventListener('pointerdown', dismissOutside);
  document.removeEventListener('focusin', dismissOutside);
  headerObserver?.disconnect();
});
const loginTarget = computed(() => {
  if (route.name === 'not-found') return '/users/login';
  return route.path === '/users/login' ? route.fullPath : { path: '/users/login', query: { redirect: route.fullPath } };
});
</script>
<template lang="pug">
header.site-header(ref="header" :class="{ compact, atlas, 'world-section': worldSection, 'menu-open': menuOpen, 'signed-in': user }" @keydown.esc="closeMenu")
  .container.navbar
    router-link.brand(to="/" aria-label="Ablakin — главная" @click="menuOpen = false")
      img.brand-logo(src="/ablakin-fire-logo.png" alt="" width="40" height="40" decoding="async")
      span.brand-name(v-show="!compact") ablakin
    nav.atlas-tabs(v-if="atlas && !menuOpen" aria-label="Разделы игры")
      router-link(v-for="link in playerTabs" :key="link.to" :to="link.to" :aria-current="link.to === activeMobileTab(route.path, true) ? 'page' : undefined")
        font-awesome-icon(:icon="link.icon" aria-hidden="true")
        | {{ link.title }}
    .nav-account(@click="menuOpen = false")
      header-account(v-if="user" :compact="compact")
      .guest-actions(v-else-if="guest")
        router-link.nav-item(to="/users/registration" aria-label="Регистрация" title="Регистрация")
          font-awesome-icon(:icon="faUserPlus" aria-hidden="true")
          span Регистрация
        router-link(:to="loginTarget" custom v-slot="{ href, navigate }")
          n-button(tag="a" :href="href" @click="navigate" type="primary") Войти
    button.nav-toggle(ref="menuToggle" type="button" :aria-label="menuOpen ? 'Закрыть меню' : 'Все разделы сайта'" :aria-expanded="menuOpen" aria-controls="site-navigation" @click="menuOpen = !menuOpen")
      font-awesome-icon(:icon="menuOpen ? 'xmark' : 'bars'" aria-hidden="true")
  .container.header-nav#site-navigation(v-show="!compact || menuOpen")
    .header-utilities
      online-users
      daily-rewards(v-if="user")
    nav.desktop-nav(aria-label="Основная навигация")
      router-link.nav-item(v-for="link in links" :key="link.to" :to="link.to" :class="{'account-link': link.account, 'section-active': activeSection === link.to}" :aria-current="activeSection === link.to ? 'page' : undefined" :aria-label="link.title" :title="link.title" @click="menuOpen = false")
        font-awesome-icon(:icon="link.icon" aria-hidden="true")
        span.nav-label {{ link.title }}
      router-link.nav-item.nav-logout(v-if="user" to="/users/logout" aria-label="Выйти" title="Выйти")
        font-awesome-icon(icon="sign-out-alt" aria-hidden="true")
        span.nav-label Выйти
    a.nav-item.telegram-channel(v-if="channelUrl" :href="channelUrl" target="_blank" rel="noopener noreferrer" title="Канал Ablakin в Telegram" aria-label="Канал Ablakin в Telegram")
      font-awesome-icon(:icon="faTelegram" aria-hidden="true")
</template>
<style scoped lang="scss">
.site-header { position: sticky; top: 0; z-index: 50; background: var(--bg-surface); border-bottom: 1px solid var(--border); }
.navbar, .nav-account, .desktop-nav, .header-nav, .header-utilities, .guest-actions { display: flex; align-items: center; gap: .5rem; }
.world-section > .container { max-width: 1320px; }
.navbar { min-height: 3.25rem; flex-wrap: nowrap; padding-block: .25rem; transition: min-height .18s ease; }
.compact .navbar { min-height: 3.25rem; }
.compact { box-shadow: none; }
.header-nav { justify-content: flex-start; flex-wrap: wrap; padding-block: .25rem; gap: .25rem; border-top: 1px solid var(--border); }
.header-utilities { display: none; }
.brand { display: inline-flex; align-items: center; gap: .5rem; min-height: 2.75rem; font-size: 1.4rem; font-weight: 800; letter-spacing: -.04em; color: var(--primary); transition: font-size .18s ease; }
.compact .brand { font-size: 1.2rem; }
.brand-logo { display: block; width: 2rem; height: 2rem; object-fit: contain; flex-shrink: 0; }
.compact .brand-logo { width: 2rem; height: 2rem; }
.desktop-nav { display: flex; gap: .25rem; min-width: 0; margin-right: auto; }
.telegram-channel { justify-content: center; min-width: 2.75rem; padding: .5rem; font-size: 1.5rem; }
.telegram-channel svg { color: #2aabee; }
.nav-label { display: none; }
.desktop-nav .nav-item { justify-content: center; min-width: 2.75rem; border-radius: var(--control-radius); padding-inline: .5rem; white-space: nowrap; font-size: .875rem; }
.desktop-nav svg { width: 1rem; flex-shrink: 0; font-size: 1rem; }
.desktop-nav .section-active { color: var(--primary); background: var(--primary-soft); }
.nav-account { min-width: 0; flex: 1; justify-content: flex-end; margin-left: auto; }
.guest-actions { justify-content: flex-end; }
.guest-actions .nav-item { color: var(--text); }
.nav-toggle { display: inline-grid; place-items: center; flex: 0 0 2.75rem; width: 2.75rem; height: 2.75rem; padding: 0; border: 1px solid transparent; border-radius: .5rem; color: var(--text-muted); background: transparent; cursor: pointer; }
.nav-toggle:hover, .nav-toggle[aria-expanded='true'] { color: var(--primary); background: var(--primary-soft); }
.menu-open .desktop-nav { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr)); width: 100%; }
.menu-open .desktop-nav .nav-item { display: flex; justify-content: flex-start; padding-inline: .25rem; white-space: normal; }
.menu-open .nav-label { display: inline; }
.menu-open .header-utilities { display: flex; order: 2; margin-right: auto; }
@media (max-width: 63.99rem) {
  .navbar { min-height: 3.5rem; }
  .compact .navbar { min-height: 2.75rem; padding-block: 0; }
  .compact .brand-logo { width: 1.5rem; height: 1.5rem; }
  .site-header:not(.menu-open) .header-nav { display: none; }
  .menu-open .header-nav {
    position: absolute; inset: 100% 0 auto; width: 100%; max-width: none;
    max-height: calc(100dvh - var(--site-header-height, 3.5rem) - var(--mobile-nav-height));
    overflow-y: auto; overscroll-behavior: contain; padding: .5rem .75rem;
    background: var(--bg-surface); border-bottom: 1px solid var(--border);
    box-shadow: 0 .75rem 1rem #0005;
  }
  .menu-open .header-utilities { order: 0; }
  .menu-open .desktop-nav { order: -1; }
}
@media (max-width: 47.99rem) {
  .brand { font-size: 1rem; gap: .25rem; flex-shrink: 0; }
  .brand-logo { width: 2rem; height: 2rem; }
  .brand-name { display: none; }
  .navbar, .nav-account, .guest-actions { gap: .25rem; }
  .guest-actions .nav-item { padding: .5rem; justify-content: center; min-width: 2.75rem; }
  .guest-actions .nav-item span { display: none; }
}
@media (max-width: 21.99rem) {
  .signed-in .navbar { width: calc(100% - .5rem); gap: 0; }
  .signed-in .brand-logo { width: 1.5rem; height: 1.5rem; }
}
@media (min-width: 64rem) {
  .navbar { min-height: 3.75rem; }
  .brand-logo { width: 2.5rem; height: 2.5rem; }
  .header-utilities { display: flex; }
  .desktop-nav { flex-wrap: wrap; gap: .25rem; }
  .site-header:not(.compact):not(.menu-open) .nav-toggle { display: none; }
}
@media (min-width: 75rem) {
  .site-header:not(.compact):not(.menu-open) {
    display: grid; grid-template-columns: auto auto minmax(0, 1fr); align-items: center;
    column-gap: .75rem; padding: .5rem max(1rem, (100% - 73.75rem) / 2);
    &.world-section { padding-inline: max(1rem, (100% - 82.5rem) / 2); }
    .navbar { display: contents; }
    .nav-account { grid-column: 3; grid-row: 1; max-width: 100%; }
    .header-nav { grid-column: 2; grid-row: 1; padding: 0; border: 0; width: auto; }
  }
}
@media (min-width: 64rem) and (max-width: 74.99rem) {
  .site-header:not(.menu-open) .desktop-nav .nav-item { font-size: .8125rem; gap: .25rem; }
}
.atlas-tabs { display: none; }
@media (min-width: 64rem) {
  .site-header.atlas:not(.menu-open) { display: block; padding: 0; background: var(--bg-base); }
  .site-header.atlas:not(.menu-open) .navbar { display: flex; min-height: 3.8rem; padding-block: 0; }
  .site-header.atlas:not(.menu-open) .nav-toggle { display: inline-grid; }
  .site-header.atlas:not(.menu-open) .header-nav { display: none; }
  .atlas .brand { color: var(--text); }
  .atlas-tabs { display: flex; align-self: stretch; gap: clamp(.4rem, 1.8vw, 2rem); margin-left: clamp(.4rem, 2vw, 2rem); }
  .atlas-tabs a { display: inline-flex; align-items: center; gap: .55rem; padding: 0 .7rem; font-size: 1.03rem; font-weight: 700; color: var(--text); border-block: 3px solid transparent; }
  .atlas-tabs a:hover, .atlas-tabs a[aria-current] { border-bottom-color: var(--primary); }
  .atlas-tabs a[aria-current] svg { color: var(--primary); }
}
.site-header.compact:not(.menu-open) {
  .navbar { min-height: 2.45rem; padding-block: .08rem; }
  .brand, .nav-toggle, .nav-account, .nav-item, .atlas-tabs a { min-height: 2.35rem; height: 2.35rem; }
  .brand-logo { width: 1.45rem; height: 1.45rem; }
  :deep(.account-login), :deep(.metric), :deep(.bell-button) { min-height: 2.35rem; height: 2.35rem; }
  :deep(.bell-button svg) { font-size: 1rem; }
  :deep(.notification-badge) { font-size: .62rem; min-width: 1rem; height: 1rem; right: -.45rem; top: -.33rem; }
}
@media (prefers-reduced-motion: reduce) { .navbar, .brand { transition: none; } }
</style>
