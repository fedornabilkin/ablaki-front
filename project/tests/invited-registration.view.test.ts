import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { beforeEach, expect, it, vi } from 'vitest';
import Registration from '@/components/pages/user/Registration.vue';
import { campaignQuery } from '@/services/campaignQuery';

const { dispatch, push, query } = vi.hoisted(() => ({
  dispatch: vi.fn(), push: vi.fn(),
  query: { utm_source: 'telegram', utm_medium: 'social', utm_campaign: 'world', utm_content: 'qa',
    camera: '1,2,1.5', wall_visit_token: 'never-in-url', extra: 'omit' }
}));
vi.mock('vue-router', () => ({ useRoute: () => ({ query }), useRouter: () => ({ push }) }));
vi.mock('vuex', () => ({ useStore: () => ({ dispatch, getters: {} }) }));
vi.mock('@/services/api/referrals', () => ({ invitation: () => ({ username: 'Inviter' }) }));
vi.mock('@/components/auth/TelegramAuth.vue', () => ({ default: {} }));
vi.mock('naive-ui', () => ({
  NAlert: {}, NButton: {}, NCard: {}, NCheckbox: {}, NForm: {}, NFormItem: {}, NInput: {}, NSpin: {},
  useNotification: () => ({ success: vi.fn() })
}));

async function form() {
  let page: any;
  await renderToString(createSSRApp({
    setup() {
      page = (Registration as any).setup();
      return () => h('div');
    }
  }));
  page.formRef.value = { validate: vi.fn().mockResolvedValue(undefined) };
  page.form.value = { username: 'Newcomer', email: 'new@example.org', password: 'fixture', passwordRepeat: 'fixture', rules: true };
  return page;
}

beforeEach(() => vi.clearAllMocks());

it('locks even during async validation and follows only the four public tags after registration', async () => {
  const page = await form();
  await Promise.all([page.submit(), page.submit()]);
  expect(page.inviter).toBe('Inviter');
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(push).toHaveBeenCalledWith({ path: '/', query: {
    utm_source: 'telegram', utm_medium: 'social', utm_campaign: 'world', utm_content: 'qa'
  } });
  expect(campaignQuery({ utm_source: ['first', 'second'], utm_medium: ' ', utm_campaign: null })).toEqual({});
});

it('does not retry or redirect on failed validation or a lost response, permits explicit retry', async () => {
  const page = await form();
  page.formRef.value.validate.mockRejectedValueOnce([]);
  await page.submit();
  expect(dispatch).not.toHaveBeenCalled();
  dispatch.mockRejectedValueOnce({ errors: { username: 'Занято' } }).mockRejectedValueOnce(new Error('offline'));
  await page.submit();
  expect(page.rules.username.at(-1).validator()).toEqual(new Error('Занято'));
  await page.submit();
  expect(dispatch).toHaveBeenCalledTimes(2);
  expect(page.submitError.value).toContain('Проверьте');
  expect(push).not.toHaveBeenCalled();
  await page.submit();
  expect(push).toHaveBeenCalledTimes(1);
});
