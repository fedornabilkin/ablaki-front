<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import { NCard } from 'naive-ui';
import { useStore } from 'vuex';
import WorldActivityPanel from './world/WorldActivityPanel.vue';
import RandomTip from '@/components/RandomTip.vue';
import PrizeFund from '@/components/home/PrizeFund.vue';
import { list, emptyPage } from '@/services/api/portal';
import { usePageRequest } from '@/hooks/usePageRequest';
import RequestState from '@/components/RequestState.vue';
import ForumThemeList from '@/components/forum/ForumThemeList.vue';
import UserList from '@/components/user/UserList.vue';
const WorldAtlas = defineAsyncComponent(() => import('./world/WorldAtlas.vue'));
const publicRevision = ref(0);
const store = useStore();
const player = computed(() => store.getters['auth/isAuthenticated'] && store.getters['auth/user']?.id);
const restoring = computed(() => store.getters['auth/isAuthorized'] && store.getters['auth/authStatus'] === 'loading');
const unavailable = ref(new Set<number>());
watch(() => store.state.auth.revision, () => unavailable.value.clear());
const forum = usePageRequest(() => list('forum-theme', 1, { sort: '-last_comment_created_at', 'per-page': 5 }), emptyPage(), [() => store.state.auth.revision]);
const users = usePageRequest(() => list('users', 1, { sort: '-created_at', 'per-page': 7 }), emptyPage());
</script>
<template lang="pug">
world-atlas(v-if="!restoring" home :key="[player || 'guest', store.state.auth.revision].join(':')" :spectator="!player" :public-revision="publicRevision"
  @public-denied="unavailable.add($event)" @public-open="unavailable.delete($event)")
  template(#chronicle)
    world-activity-panel(v-if="!player" public-feed :unavailable="unavailable" @public-change="publicRevision++" :session="store.state.auth.revision")
.container.page.home
  .entry(v-if="!player")
    router-link.enter-world(to="/world")
      font-awesome-icon(icon="compass" aria-hidden="true")
      | Войти в мир
  .home-main.stack
    n-card.discussions
      template(#header)
        h2.section-title
          font-awesome-icon(icon="comments" aria-hidden="true")
          | Обсуждения
      template(#header-extra)
        router-link.icon-link(to="/forum" title="Все темы" aria-label="Все темы")
          font-awesome-icon(icon="arrow-right" aria-hidden="true")
      request-state(:loading="forum.loading.value" :error="forum.error.value" :empty="!forum.data.value.items.length" @retry="forum.refresh")
        forum-theme-list(:themes="forum.data.value.items")
  .home-side.stack
    prize-fund
    n-card.members
      template(#header)
        h2.section-title
          font-awesome-icon(icon="users" aria-hidden="true")
          | Новые участники
      template(#header-extra)
        router-link.icon-link(to="/users" title="Все участники" aria-label="Все участники")
          font-awesome-icon(icon="arrow-right" aria-hidden="true")
      request-state(:loading="users.loading.value" :error="users.error.value" :empty="!users.data.value.items.length" @retry="users.refresh")
        user-list(:users="users.data.value.items")
    random-tip
</template>
<style scoped lang="scss">
.home {
  display: grid; padding-top: 0; align-items: start; gap: var(--gutter);
  grid-template-columns: minmax(0, 1fr);
  :deep(.n-card-header) { padding-block: .5rem; border-bottom: 1px solid var(--border); }
  :deep(.n-card-header__main) { min-width: 0; }
  :deep(.n-card__content:last-child) { padding-bottom: .25rem; }
}
.entry { grid-column: 1 / -1; }
.enter-world {
  display: inline-flex; gap: .5rem; align-items: center; justify-content: center; padding-inline: 1rem;
  min-height: 2.75rem; background: var(--primary); color: var(--text-on-acc); border-radius: var(--control-radius);
  font-size: .875rem; font-weight: 650;
  &:hover { background: var(--primary-hover); }
}
@media (min-width: 48rem) {
  .home { grid-template-columns: minmax(0, 2fr) minmax(18rem, 1fr); }
}
@media (max-width: 47.99rem) {
  .home-main, .home-side { display: contents; }
  .discussions { grid-row: 5; }
  .enter-world { padding-inline: .75rem; }
}
</style>
