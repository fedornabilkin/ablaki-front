<template>
    <div class="container page registration-page">
      <n-card>
        <template #header><h1>Регистрация</h1></template>
        <p v-if="inviter" class="inviter">Вас приглашает {{ inviter }}. После привязки своего Telegram и первых игровых действий вы сможете получить 50 Cr и до 5 рейтинга.</p>
        <telegram-auth signup />
        <n-alert
            title="Получив халявные кредиты и Кг, потрать их с максимальной выгодой, а не как закалялась сталь."
            type="info"
            :closable="false"
        />

        <p v-if="submitError" role="alert">{{ submitError }}</p>
        <n-spin :show="isLoading">
            <n-form
                :model="form"
                ref="formRef"
                :rules="rules"
                label-placement="top"
                class="mt-3"
                @submit.prevent="submit"
                size="large"
            >
                <n-form-item label="Логин" path="username">
                    <n-input v-model:value="form.username" placeholder="Логин" :input-props="{ autocomplete: 'username', 'aria-label': 'Логин' }"></n-input>
                </n-form-item>
                <n-form-item label="Email" path="email">
                    <n-input v-model:value="form.email" placeholder="Email" :input-props="{ type: 'email', autocomplete: 'email', 'aria-label': 'Email' }"></n-input>
                </n-form-item>
                <n-form-item label="Пароль" path="password">
                    <n-input type="password" v-model:value="form.password" placeholder="Пароль" show-password-on="click" :input-props="{ autocomplete: 'new-password', 'aria-label': 'Пароль' }"></n-input>
                </n-form-item>
                <n-form-item label="Пароль еще раз" path="passwordRepeat">
                    <n-input type="password" v-model:value="form.passwordRepeat" placeholder="Повторите пароль" show-password-on="click" :input-props="{ autocomplete: 'new-password', 'aria-label': 'Повторите пароль' }"></n-input>
                </n-form-item>
                <n-form-item label="" path="rules">
                    <n-checkbox v-model:checked="form.rules" class="rules-checkbox">Согласен со всем, что вы там понаписали</n-checkbox>
                </n-form-item>

                <n-form-item>
                    <n-button type="primary" attr-type="submit" :disabled="!btnEnabled || submitting" :loading="submitting" class="submit-button">Регистрация</n-button>
                </n-form-item>
            </n-form>
        </n-spin>
      </n-card>
    </div>
</template>

<script>
import { invitation } from '@/services/api/referrals';
import TelegramAuth from '@/components/auth/TelegramAuth.vue';
import { computed, ref } from "vue";
import {
  NAlert,
  NCard,
  NSpin,
  NForm,
  NFormItem,
  NInput,
  NCheckbox,
  NButton,
  useNotification,
} from 'naive-ui';
import { useStore } from 'vuex';
import { campaignQuery } from '@/services/campaignQuery';
import { useRoute, useRouter } from 'vue-router';

export default {
    components: {
        TelegramAuth,
        NAlert,
        NCard,
        NSpin,
        NForm,
        NFormItem,
        NInput,
        NCheckbox,
        NButton,
    },
    setup() {
        const store = useStore();
        const router = useRouter();
        const route = useRoute();
        const notification = useNotification();

        const formRef = ref();
        const form = ref({
            username: "",
            email: "",
            password: "",
            passwordRepeat: "",
            rules: false,
        });

        const errors = {};

        const isLoading = computed(() => store.getters['auth/authStatus'] === "loading");

        const makeServerErrorValidator = (key) => (rule, value) => {
            if (errors[key]) {
                const msg = errors[key];
                errors[key] = "";
                return new Error(msg);
            }
            return true;
        };

        const rules = {
            username: [
                {
                    required: true,
                    message: "Введите логин",
                    trigger: "blur",
                }, {
                    min: 3,
                    max: 100,
                    message: "Логин должен быть не менее 3х символов",
                    trigger: "blur",
                }, {
                    validator: makeServerErrorValidator('username'),
                    trigger: ["blur", "input"],
                }
            ],
            email: [
                {
                    required: true,
                    type: "email",
                    message: "Введите корректный Email",
                    trigger: "blur",
                }, {
                    validator: makeServerErrorValidator('email'),
                    trigger: ["blur", "input"],
                }
            ],
            password: [
                {
                    required: true,
                    message: "Введите пароль",
                    trigger: "blur",
                }, {
                    validator: makeServerErrorValidator('password'),
                    trigger: ["blur", "input"],
                }
            ],
            passwordRepeat: [
                {
                    required: true,
                    message: "Введите пароль повторно",
                    trigger: "blur",
                }, {
                    validator: (rule, value) => {
                        if (value !== form.value.password) {
                            return new Error('Пароли должны совпадать');
                        }
                        return true;
                    },
                    trigger: ["blur", "input"],
                }
            ],
            rules: [
                {
                    validator: (rule, value) => {
                        if (value === false) {
                            return new Error('С этим придеться согласиться');
                        }
                        return true;
                    },
                    trigger: ["blur", "change"],
                }
            ]
        };

        const isAuthenticated = computed(() => store.getters['auth/isAuthenticated']);
        if (isAuthenticated.value) {
            router.push({ path: '/', query: campaignQuery(route.query) });
        }

        const submitting = ref(false);
        const submitError = ref('');
        const submit = async () => {
            if (submitting.value || !btnEnabled.value) return;
            submitting.value = true;
            submitError.value = '';
            try {
                // Lock before asynchronous validation, including a second Enter.
                try { await formRef.value.validate(); } catch { return; }
                const { username, email, password } = form.value;
                await store.dispatch('auth/registration', { username, email, password });
                notification.success({
                    title: 'Успешно',
                    content: 'Аккаунт создан. Для участия в программе приглашений привяжите свой Telegram в профиле.',
                    duration: 4500,
                });
                await router.push({ path: '/', query: campaignQuery(route.query) });
            } catch (e) {
                if (e?.errors && Object.keys(e.errors).length) {
                    Object.assign(errors, e.errors);
                    await formRef.value.validate().catch(() => {});
                } else {
                    submitError.value = 'Не удалось подтвердить регистрацию. Проверьте, создан ли аккаунт, прежде чем повторять.';
                }
            } finally {
                submitting.value = false;
            }
        };

        const btnEnabled = computed(() => form.value.username && form.value.email && form.value.password && form.value.passwordRepeat && form.value.rules);

        return {
            inviter: invitation()?.username,
            formRef,
            form,
            rules,
            isLoading,
            btnEnabled,
            submitting,
            submitError,
            submit,
        };
    },
};
</script>

<style lang="scss" scoped>
.registration-page { max-width: 34rem; }
.inviter { overflow-wrap: anywhere; }
.registration-page h1 { margin: 0; font-size: 1.5rem; }
.rules-checkbox {
    height: auto;
    margin: 0.5rem 0 0;
}

.submit-button {
    margin-top: .5rem;
}
</style>
