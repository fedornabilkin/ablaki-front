<script setup lang="ts">
defineProps<{ count: number; here?: boolean }>();
</script>
<template lang="pug">
button.world-presence(type="button" aria-haspopup="dialog" title="Показать список пользователей" :aria-label="`${here ? 'Вы здесь. ' : ''}Персонажей в объекте и его ветке: ${count}. Показать список пользователей`")
  span.location-dot(v-if="here" aria-hidden="true")
  span.world-presence-label(v-if="here") Вы здесь
  font-awesome-icon(icon="users" aria-hidden="true")
  span {{ count }}
</template>
<style scoped>
.world-presence { display: inline-flex; align-items: center; gap: .35rem; min-height: 2.5rem; padding: 0 .45rem; color: var(--primary); background: transparent; border: 0; border-radius: .5rem; font: inherit; white-space: nowrap; cursor: pointer; }
.world-presence:hover, .world-presence:focus-visible { background: var(--primary-soft); }
.location-dot { width: .5rem; height: .5rem; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 3px var(--primary-soft); }
.world-presence-label { display: none; }
@media(min-width: 64rem) { .world-presence-label { display: inline; } }
</style>
