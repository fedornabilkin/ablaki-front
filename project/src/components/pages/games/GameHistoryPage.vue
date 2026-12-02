<script setup lang="ts">
import GameHistoryPanel from './GameHistoryPanel.vue';
import GameToolbar from './GameToolbar.vue';
import GamePageLayout from './GamePageLayout.vue';
import type { HistoryGameKind } from '@/services/api/gameHistory';
defineProps<{ kind: HistoryGameKind }>();
</script>
<template lang="pug">
game-toolbar(:kind="kind" :inline-create="false")
game-page-layout(:kind="kind" :show-recent="false")
  game-history-panel(:key="kind" :kind="kind")
</template>
