<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';

export interface WorldAction {
  id: string;
  label: string;
  icon: string;
  iconOnly?: boolean;
  to?: RouteLocationRaw;
  hint?: string;
  active?: boolean;
  disabled?: boolean;
}
defineProps<{ label: string; items: readonly WorldAction[] }>();
const emit = defineEmits<{ select: [id: string] }>();
</script>
<template lang="pug">
.world-action-bar(role="group" :aria-label="label")
  template(v-for="item in items" :key="item.id")
    router-link.world-toolbar-action(v-if="item.to" :to="item.to" active-class="" exact-active-class="" :class="{ active: item.active }" :aria-label="item.label" :title="item.hint || item.label" :aria-current="item.active ? 'page' : undefined")
      font-awesome-icon(:icon="item.icon" aria-hidden="true")
      span.world-action-label(v-if="!item.iconOnly") {{ item.label }}
    button.world-toolbar-action(v-else type="button" :disabled="item.disabled" :class="{ active: item.active }" :aria-label="item.label" :title="item.hint || item.label" :aria-pressed="item.active" @click="emit('select', item.id)")
      font-awesome-icon(:icon="item.icon" aria-hidden="true")
      span.world-action-label(v-if="!item.iconOnly") {{ item.label }}
  slot
</template>
<style scoped>
.world-action-bar { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; min-width: 0; }
.world-toolbar-action { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; flex: 0 0 auto; min-width: 2.75rem; min-height: 2.75rem; padding: .5rem; border: 1px solid var(--border); border-radius: var(--control-radius); background: var(--bg-surface); color: var(--text-muted); font: inherit; font-size: .875rem; font-weight: 600; cursor: pointer; transition: background-color 160ms ease, border-color 160ms ease; }
.world-toolbar-action > svg { width: 1rem; flex: none; }
.world-toolbar-action:hover:not(:disabled), .world-toolbar-action.active { color: var(--primary); border-color: color-mix(in srgb, var(--primary) 60%, var(--border)); background: var(--primary-soft); }
.world-toolbar-action:disabled { cursor: default; opacity: .45; }
.world-toolbar-action:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.world-action-label { display: none; }
@media(max-width: 23rem) { .world-action-bar { gap: .25rem; } }
@media(min-width: 64rem) { .world-action-label { display: inline; }.world-toolbar-action { padding-inline: .75rem; } }
[data-design=compact] .world-action-label { display: none; }
[data-design=compact] .world-toolbar-action { padding-inline: .5rem; }
[data-design=columns] .world-toolbar-action.active { background: var(--primary); color: var(--text-on-acc); }
@media(prefers-reduced-motion: reduce) { .world-toolbar-action { transition: none; } }
</style>
