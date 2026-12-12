<script setup lang="ts">
import { NPopconfirm, NPopover, NTooltip } from 'naive-ui';
import { computed, ref } from 'vue';
import { usePopoverViewport } from '@/hooks/usePopoverViewport';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ kind?: 'tooltip' | 'confirm' }>();
const surface = computed(() => props.kind === 'tooltip' ? NTooltip : props.kind === 'confirm' ? NPopconfirm : NPopover);
const content = ref<HTMLElement | null>(null);
usePopoverViewport(content);
</script>
<template lang="pug">
component.app-popover(:is="surface" v-bind="$attrs" to="body" :show-arrow="false" :flip="true")
  .app-popover-content(ref="content")
    slot
  template(v-for="name in Object.keys($slots).filter(name => name !== 'default')" #[name]="slotProps")
    slot(:name="name" v-bind="slotProps || {}")
</template>
<style>
/* Keep the initial placement out of document overflow, even before the first measurement. */
.v-binder-follower-container:has(> .v-binder-follower-content > .app-popover) { position: fixed; height: 100%; overflow: clip; }
.app-popover-anchor { transition-property: none !important; }
/* Measure the full surface during the enter/leave fade instead of its scaled animation. */
.app-popover.n-popover.n-popover-shared {
  box-sizing: border-box; min-width: 0; max-width: min(32rem, calc(100vw - 32px));
  max-height: min(var(--popover-max-height, 36rem), calc(100dvh - 32px));
  transform: none; padding: .75rem; border-radius: .75rem; outline: 1px solid var(--border); outline-offset: -1px;
  overflow: auto; overscroll-behavior: contain; overflow-wrap: anywhere; white-space: normal;
}
.app-popover .n-popover__content, .app-popover-content { min-width: 0; max-width: 100%; }
.app-popover-content > * { box-sizing: border-box; max-width: 100%; min-width: 0; }
.app-popover .n-popconfirm__action { flex-wrap: wrap; row-gap: .5rem; }
.app-popover-content > :first-child { margin-top: 0; }
.app-popover-content > :last-child { margin-bottom: 0; }
</style>
