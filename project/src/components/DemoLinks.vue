<script setup lang="ts">
import { demoPath, layouts, screens } from '@/entities/world/demoScreens';
</script>
<template lang="pug">
nav.demo-links(aria-label="Демо-страницы")
  strong Демо
  .demo-links-row(v-for="page in screens" :key="page.id")
    span
      font-awesome-icon(:icon="page.icon" aria-hidden="true")
      |  {{ page.title }}
    router-link(v-for="layout in layouts" :key="layout.id" :to="demoPath(page.id, layout.id)" :aria-label="page.title + ' · ' + page.names[layout.id - 1]" :title="page.names[layout.id - 1]") {{ page.names[layout.id - 1] }}
</template>
<style scoped>
.demo-links { display:grid; gap:.4rem; margin:0 auto 1rem; color:var(--text); max-width:42rem; }
.demo-links-row,.demo-links-row span { display:grid; align-items:center; gap:.3rem; }
.demo-links-row { grid-template-columns:8rem repeat(3,minmax(0,1fr)); }
.demo-links-row span { display:flex; gap:.55rem; font-weight:650; }
.demo-links-row svg { color:var(--primary); width:1rem; }
.demo-links-row a { display:grid; place-items:center; min-height:44px; border:1px solid var(--border); border-radius:.6rem; font-weight:600; color:var(--text); }
.demo-links-row a:hover, .demo-links-row a[aria-current] { border-color:var(--primary); color:var(--primary); background:var(--primary-soft); }
@media(max-width:34rem) { .demo-links-row { grid-template-columns:repeat(3,minmax(0,1fr)); } .demo-links-row span { grid-column:1/-1; margin:.4rem 0; } }
</style>
