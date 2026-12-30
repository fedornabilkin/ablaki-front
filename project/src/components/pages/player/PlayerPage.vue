<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from 'vuex';
import { demoPath, layouts, screens, type DemoLayout, type DemoScreen } from '@/entities/world/demoScreens';
const props = defineProps<{ page: DemoScreen; layout?: DemoLayout }>();
const route = useRoute(), store = useStore();
const panelLayout = computed(() => props.layout ?? (props.page === 'backpack' ? 1 : undefined));
const screen = computed(() => screens.find(s => s.id === props.page)!);
// Existing bookmarks with an object list page still open that list.
const showObjects = computed(() => !props.layout && props.page === 'character' && route.query.objects_page !== undefined);
const WorldCharacterPage = defineAsyncComponent(() => import('../world/WorldCharacterPage.vue'));
const components = {
  character: defineAsyncComponent(() => import('./CharacterProfile.vue')),
  backpack: defineAsyncComponent(() => import('../craft/Workshop.vue')),
  craft: defineAsyncComponent(() => import('./PlayerCraft.vue')),
};
</script>
<template lang="pug">
world-character-page(v-if="showObjects")
section.container.player-page(v-else :class="{ 'demo-page': layout }" :data-screen="page" :aria-label="screen.title")
  h1.screen-name(v-if="!layout && page !== 'craft'") {{ screen.title }}
  header.demo-head(v-else)
    .demo-name
      h1 {{ screen.title }}
      small(v-if="layout") Демо · действия меняют данные игры
    nav.variants(v-if="layout" aria-label="Вариант интерфейса")
      router-link(v-for="item in layouts" :key="item.id" :to="{ path: demoPath(page, item.id), query: route.query, hash: route.hash }" :title="screen.names[item.id - 1]" :aria-label="screen.names[item.id - 1]" :aria-current="layout === item.id ? 'page' : undefined")
        font-awesome-icon(:icon="item.icon" aria-hidden="true")
        span {{ screen.names[item.id - 1] }}
  component(:is="components[page]" :key="store.state.auth.revision" :demo-layout="panelLayout")
</template>
<style scoped>
.player-page { --ink:var(--primary); --wash:var(--primary-soft); --edge:#79502b; --muted:var(--text-muted); --card:var(--bg-surface); --good:#7de3bc; --thin:var(--border); color:var(--text); padding-block:.7rem 1.5rem; max-width:60rem; overflow-wrap:anywhere; }
.player-page:not(.demo-page)[data-screen=character] { max-width:44rem; }
.screen-name { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; white-space:nowrap; clip-path:inset(50%); }
.demo-head { display:flex; align-items:center; justify-content:space-between; gap:.5rem; margin-bottom:.65rem; }
.demo-name h1 { margin:0; font-size:clamp(1.18rem, 5vw, 1.5rem); line-height:1.2; letter-spacing:-.03em; }
.demo-name small { color:var(--muted); font-size:.72rem; }
.variants { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); padding:3px; border:1px solid var(--thin); background:var(--card); border-radius:.8rem; }
.variants a { display:flex; align-items:center; gap:.35rem; padding:0 .7rem; justify-content:center; min-height:44px; font-size:.82rem; font-weight:600; color:var(--muted); border-radius:.6rem; }
.variants a[aria-current="page"] { color:var(--ink); background:var(--wash); box-shadow:inset 0 0 0 1px var(--edge); }
.variants a:hover { color:white; }
.player-page :deep(:focus-visible) { outline:2px solid var(--ink); outline-offset:-2px; }
.player-page :deep(.demo-tool) { display:inline-grid; place-items:center; min-width:44px; min-height:44px; border-radius:.7rem; border:1px solid var(--thin); background:var(--card); color:var(--ink); cursor:pointer; font:inherit; }
.player-page :deep(.demo-tool:disabled) { opacity:.5; }
@media(max-width:44rem) {
  .demo-head { display:grid; grid-template-columns:minmax(0,1fr); }
  .demo-name { display:flex; align-items:center; justify-content:space-between; gap:.45rem; }
  .demo-name small { max-width:54%; text-align:right; line-height:1.15; }
  .variants a { padding:0; font-size:.76rem; }
}
@media(max-width:22rem) { .variants svg { display:none; } }
</style>
