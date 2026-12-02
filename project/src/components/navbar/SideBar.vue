<script setup>
import { computed } from "@vue/reactivity";
import { useStore } from "vuex";
import { NButton } from "naive-ui";

const store = useStore();
const isAuthenticated = computed(() => store.getters['auth/isAuthenticated']);

const menuItems = computed(() => isAuthenticated.value ? [] : [
    {anchor: 'Войти', url: '/users/login', title: 'Авторизация', icon: 'user'}
]);
</script>

<template lang="pug">
  .sidebar-bar(v-if="menuItems.length")
    .container.menu-games
      router-link.menu-games-item(v-for='item in menuItems' :key='item.url' :to='item.url')
        n-button(text)
          template(#icon)
            font-awesome-icon(:icon='item.icon')
          | {{ item.anchor }}

</template>

<style lang="scss" scoped>
.sidebar-bar {
    background: var(--bg-surface);
    border-bottom: 0.0625rem solid var(--border);
}

.menu-games {
    display: flex;
    // mobile-first: на узком экране пункты распределяются равномерно
    justify-content: space-around;
    // margin: 0 2rem;

    @media (min-width: 36rem) {
        justify-content: flex-start;
    }

    .menu-games-item {
        font-size: 1rem;
        position: relative;

        &.router-link-active {
            &::after {
                content: '';
                position: absolute;
                bottom: 0;
                left: 10%;
                width: 80%;
                height: 0.25rem;
                background: var(--primary);
                border-radius: 0.25rem;
            }
        }

        :deep(.n-button) {
            // mobile-first: на узком экране иконка над подписью
            display: flex;
            flex-direction: column;
            padding: .8rem 0;
            font-size: inherit;
            height: auto;

            & .n-button__icon + span {
                margin-left: unset;
                margin-top: .5rem;
                font-size: .9rem;
            }

            @media (min-width: 36rem) {
                flex-direction: row;
                padding: 1rem;

                & .n-button__icon + span {
                    margin-top: 0;
                    font-size: inherit;
                }
            }
        }
    }
}
</style>