<script setup lang="ts">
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
const store = useStore();
const forum = usePageRequest(() => list('forum-theme', 1, { sort: '-last_comment_created_at', 'per-page': 5 }), emptyPage(), [() => store.state.auth.revision]);
const users = usePageRequest(() => list('users', 1, { sort: '-created_at', 'per-page': 7 }), emptyPage());
</script>
<template lang="pug">
.container.page.home
  section.hero
    h1 Мир #[span Ablakin]
    router-link.enter-world(to="/world")
      font-awesome-icon(icon="compass" aria-hidden="true")
      | Войти в мир
  .home-main.stack
    world-activity-panel(public-feed :session="store.state.auth.revision")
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
  display: grid; align-items: start; gap: var(--gutter);
  grid-template-columns: minmax(0, 1fr);
  :deep(.n-card-header) { padding-block: .5rem; border-bottom: 1px solid var(--border); }
  :deep(.n-card-header__main) { min-width: 0; }
  :deep(.n-card__content:last-child) { padding-bottom: .25rem; }
}
.hero {
  grid-column: 1 / -1; display: flex; flex-direction: column; align-items: flex-start; justify-content: center;
  gap: 1rem; min-height: 11rem; padding: 1.5rem 2rem;
  background: linear-gradient(90deg, #191919 10%, transparent 58%), url('@/assets/valley.svg') right center / auto 100% no-repeat, #191919;
  border-radius: var(--panel-radius); border: 1px solid var(--border);
}
h1 { margin: 0; font-size: clamp(1.5rem, 3vw, 2.25rem); line-height: 1.15; letter-spacing: -.035em; }
h1 span { color: var(--primary); }
.enter-world {
  display: inline-flex; gap: .5rem; align-items: center; justify-content: center; padding-inline: 1rem;
  min-height: 2.75rem; background: var(--primary); color: var(--text-on-acc); border-radius: var(--control-radius);
  font-size: .875rem; font-weight: 650;
  &:hover { background: var(--primary-hover); }
}
[data-design=compact] .hero {
  flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap;
  min-height: 0; gap: .5rem; padding: 0; border: 0; background: none;
  h1 { font-size: 1.5rem; }
}
@media (min-width: 48rem) {
  .home { grid-template-columns: minmax(0, 2fr) minmax(18rem, 1fr); }
  [data-design=columns] .home {
    grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
    grid-template-rows: auto 1fr;
    .hero { grid-column: 1; }
    .home-side { grid-column: 2; grid-row: 1 / 3; }
  }
}
@media (max-width: 63.99rem) {
  .hero { min-height: 9rem; padding: 1rem; background-size: 100% 100%, auto 100%; background-position: left, 75% center; }
}
@media (max-width: 47.99rem) {
  .home-main, .home-side { display: contents; }
  .discussions { grid-row: 4; }
  .hero { background-image: linear-gradient(90deg, #191919 0%, #191919e6 25%, transparent 73%), url('@/assets/valley.svg'); }
  [data-design=columns] .hero { min-height: 7rem; }
  [data-design=compact] h1 { font-size: 1.25rem; }
  [data-design=compact] .enter-world { padding-inline: .75rem; }
}
</style>
