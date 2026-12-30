<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from 'vuex';
import DemoLinks from '@/components/DemoLinks.vue';
import { archiveSections } from '@/config/pageArchive';
import { workspaceNode } from '@/entities/world/workspaceNavigation';
import { useCampsiteId } from '@/hooks/useCampsiteCraft';

const route = useRoute(), store = useStore();
const home = useCampsiteId(computed(() => store.state.auth.revision));
const sections = computed(() => archiveSections(home.value, workspaceNode(route.query.node)));
</script>
<template lang="pug">
.container.page.archive
  header
    h1 Архив страниц
    p Прежние экраны и демо работают с вашими игровыми данными. Действия сохраняются в игре.
  section(v-for="section in sections" :key="section.title")
    h2 {{ section.title }}
    nav.entries(:aria-label="section.title")
      router-link.entry(v-for="link in section.links" :key="link.to" :to="link.to")
        font-awesome-icon.symbol(:icon="link.icon" aria-hidden="true")
        span
          strong {{ link.title }}
          small {{ link.hint }}
        font-awesome-icon.arrow(icon="chevron-right" aria-hidden="true")
  demo-links
</template>
<style scoped>
.archive { max-width:52rem; display:grid; gap:1.35rem; padding-block:.8rem 1.5rem; }
.archive > * { min-width:0; }
h1 { margin:0; font-size:clamp(1.45rem,5vw,1.9rem); }
p { margin:.3rem 0 0; font-size:.9rem; color:var(--text-muted); }
h2 { font-size:1.1rem; margin-bottom:.55rem; }
.entries { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr)); gap:.45rem; }
.entry { display:grid; grid-template-columns:1.5rem 1fr .75rem; align-items:center; gap:.7rem; min-height:4rem; padding:.55rem .8rem; border:1px solid var(--border); border-radius:.65rem; background:var(--bg-surface); color:var(--text); overflow-wrap:anywhere; }
.entry:hover, .entry:focus-visible { border-color:var(--primary); }
.symbol { color:var(--primary); font-size:1.15rem; justify-self:center; }
.arrow, small { color:var(--text-muted); font-size:.8rem; }
small { display:block; line-height:1.3; margin-top:.15rem; }
.demo-links { width:100%; max-width:none; margin:0; }
</style>
