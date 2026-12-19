<script setup lang="ts">
import SectionNav from './SectionNav.vue';
defineProps<{ pageTitle: string; extraLinks?: { link: string; title: string; icon?: string; type?: string }[] }>();
</script>
<template lang="pug">
.page-header.container
  .stack
    .page-heading
      h1 {{ pageTitle }}
      .actions
        slot(name="actions")
    section-nav(v-if="extraLinks?.length" label="Разделы страницы" :items="extraLinks.map(link => ({ to: link.link, label: link.title, icon: link.icon }))")
    slot
</template>
<style scoped lang="scss">
.page-header { position: relative; margin-top: var(--gutter); padding: var(--panel-inset); background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--panel-radius); }
.page-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; }
h1 { margin: 0; padding-right: 2.5rem; font-size: clamp(1.5rem, 4vw, 2rem); }
.tab-links { display: flex; flex-wrap: wrap; gap: .375rem; }
.actions { display: flex; flex-wrap: wrap; gap: .5rem; min-width: 0; }
.actions :deep(a) { display: inline-flex; align-items: center; min-height: 2.75rem; }
.selected { color: var(--primary); background: var(--primary-soft); }
</style>
