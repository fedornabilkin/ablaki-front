<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';
defineProps<{ title: string; icon: string; description?: string; parentTo?: RouteLocationRaw; parentLabel?: string }>();
</script>
<template lang="pug">
header.world-hero-surface
  .world-hero-surface__identity
    .world-hero-surface__icon(aria-hidden="true")
      font-awesome-icon(:icon="icon")
    .world-hero-surface__heading
      .world-hero-surface__title
        h1 {{ title }}
        slot(name="title-action")
      .world-hero-surface__meta(v-if="parentTo || $slots.default")
        router-link.world-hero-surface__parent(v-if="parentTo" :to="parentTo")
          font-awesome-icon(icon="arrow-left" aria-hidden="true")
          span {{ parentLabel || 'Назад' }}
        slot
  p.world-hero-surface__description(v-if="description") {{ description }}
  .world-hero-surface__actions(v-if="$slots.actions")
    slot(name="actions")
</template>
<style scoped>
.world-hero-surface { display: grid; gap: .75rem; padding: var(--panel-inset); border: 1px solid var(--border); border-radius: var(--panel-radius); background: var(--bg-surface); }
.world-hero-surface__identity { display: flex; align-items: center; gap: .75rem; min-width: 0; }
.world-hero-surface__icon { display: grid; place-items: center; flex: 0 0 2.75rem; height: 2.75rem; border-radius: var(--control-radius); border: 1px solid color-mix(in srgb, var(--primary) 60%, var(--border)); background: var(--primary-soft); color: var(--primary); font-size: 1.4rem; }
.world-hero-surface__title { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; }
.world-hero-surface__heading { min-width: 0; }
h1 { margin: 0; font-size: clamp(1.25rem, 2.2vw, 1.75rem); line-height: 1.25; overflow-wrap: anywhere; }
.world-hero-surface__meta { display: flex; align-items: center; flex-wrap: wrap; gap: .25rem .5rem; margin-top: .2rem; color: var(--text-muted); font-size: .75rem; }
.world-hero-surface__parent { display: inline-flex; align-items: center; gap: .35rem; min-height: 2rem; max-width: 100%; color: var(--primary); }
.world-hero-surface__parent > svg { flex: none; width: .8rem; }
.world-hero-surface__parent > span { min-width: 0; overflow-wrap: anywhere; }
.world-hero-surface__parent:hover { color: var(--primary-hover); }
.world-hero-surface__description { margin: 0; color: var(--text-muted); font-size: .875rem; line-height: 1.55; }
.world-hero-surface__actions { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; min-width: 0; }
[data-design=panorama] .world-hero-surface {
  background: linear-gradient(100deg, var(--bg-surface) 18%, #1c1c1c99 65%, #1c1c1ce6 94%), url('@/assets/valley.svg') center 53% / cover, var(--bg-surface);
}
[data-design=columns] .world-hero-surface { border-inline-start: .25rem solid var(--primary); }
[data-design=compact] h1 { font-size: 1.25rem; }
[data-design=compact] .world-hero-surface__heading { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .75rem; }
[data-design=compact] .world-hero-surface__meta { margin: 0; }
@media (max-width: 47.99rem) {
  [data-design=panorama] .world-hero-surface { background-position: 70% center; }
}
@media(min-width: 64rem) {
  .world-hero-surface { grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 0 1rem; }
  .world-hero-surface__description { grid-column: 1; }
  .world-hero-surface__actions { grid-column: 2; grid-row: 1 / 3; justify-content: flex-end; }
}
</style>
