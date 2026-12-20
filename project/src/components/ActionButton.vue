<script setup lang="ts">
import { NButton } from 'naive-ui';
defineProps<{ icon: string; label: string }>();
</script>
<template lang="pug">
n-button.action-button(:aria-label="label" :title="label")
  template(#icon)
    font-awesome-icon(:icon="icon" aria-hidden="true")
</template>
<style scoped>
.action-button { width: 2.75rem; padding: 0; }
.action-button :deep(.n-button__icon) { margin: 0; }
</style>
