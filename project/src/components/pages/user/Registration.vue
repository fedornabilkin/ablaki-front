<template>
    <div class="container page registration-page">
      <n-card>
        <template #header><h1>Регистрация</h1></template>
        <p v-if="inviter">Вас приглашает {{ inviter }}. После подтверждения почты и первых игровых действий вы сможете получить 50 Cr и до 5 рейтинга.</p>
        <telegram-auth signup />
        <n-alert
            title="Получив халявные кредиты и Кг, потрать их с максимальной выгодой, а не как закалялась сталь."
            type="info"
            :closable="false"
        />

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
                    <n-button type="primary" attr-type="submit" :disabled="!btnEnabled" class="submit-button">Регистрация</n-button>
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
import { useRouter } from 'vue-router';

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
            router.push('/');
        }

        const submit = () => {
            formRef.value.validate((errs) => {
                if (!errs) {
                    let username = form.value.username;
                    let email = form.value.email;
                    let password = form.value.password;

                    store.dispatch('auth/registration', {
                        username,
                        email,
                        password,
                    }).then((res) => {
                        notification.success({
                            title: 'Успешно',
                            content: 'Аккаунт создан. Почту для программы приглашений можно подтвердить в разделе «Мои рефералы».',
                            duration: 4500,
                        });

                        router.push("/");
                    }).catch(e => {
                        for (const errorKey in e.errors) {
                            errors[errorKey] = e.errors[errorKey]
                        }

                        console.log("errors", errors);
                        formRef.value.validate(() => {});
                    })
                }
            });
        };

        const btnEnabled = computed(() => form.value.username && form.value.email && form.value.password && form.value.passwordRepeat && form.value.rules);

        return {
            inviter: invitation()?.username,
            formRef,
            form,
            rules,
            isLoading,
            btnEnabled,
            submit,
        };
    },
};
</script>

<style lang="scss" scoped>
.registration-page { max-width: 34rem; }
.registration-page h1 { margin: 0; font-size: 1.5rem; }
.rules-checkbox {
    height: auto;
    margin: 0.5rem 0 0;
}

.submit-button {
    margin-top: .5rem;
}
</style>
