<script setup lang="ts">
import { useStore } from 'vuex';
import PageHeader from '@/components/PageHeader.vue';
import WorldAbsence from '../world/WorldAbsence.vue';
import { notificationSections } from '@/config/navigation';
const store = useStore();
defineProps<{ period?: number }>();
</script>
<template lang="pug">
page-header(page-title="События за время отсутствия" :extra-links="notificationSections")
.container.page
  world-absence(:period="period" :owner="Number(store.getters['auth/user']?.id ?? 0)" :session="store.state.auth.revision")
</template>
