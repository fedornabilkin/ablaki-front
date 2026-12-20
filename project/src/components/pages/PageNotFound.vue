<script setup lang="ts">
import { NButton, NResult } from 'naive-ui';
import { useRouter } from 'vue-router';

const router = useRouter();
</script>
<template lang="pug">
.container.page
  n-result(status="404" title="Страница не найдена")
    template(#icon)
      img(src="/ablakin-fire-logo.png" alt="" width="64" height="64")
    template(#footer)
      .actions
        n-button(@click="router.back()") Назад
        router-link(to="/" custom v-slot="{ href, navigate }")
          n-button(tag="a" :href="href" @click="navigate" type="primary") На главную
</template>
<style scoped>
.actions { display: flex; justify-content: center; flex-wrap: wrap; gap: var(--gutter); }
</style>
