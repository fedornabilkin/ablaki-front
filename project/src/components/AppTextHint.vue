<script setup lang="ts">
import { ref } from 'vue';
import AppPopover from '@/components/AppPopover.vue';

defineProps<{ label: string }>();
const hovered = ref(false);
const focused = ref(false);
function hide() { hovered.value = focused.value = false; }
// Pass events to the actual focusable element, keeping links, times and list items intact.
const events = {
  pointerenter: (event: PointerEvent) => { hovered.value = event.pointerType !== 'touch'; },
  pointerleave: () => { hovered.value = false; },
  focus: () => { focused.value = true; },
  blur: hide,
  keydown: (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); },
};
</script>
<template lang="pug">
app-popover(kind="tooltip" trigger="manual" placement="top" :show="hovered || focused" :animated="false")
  template(#trigger)
    slot(:events="events")
  | {{ label }}
</template>
