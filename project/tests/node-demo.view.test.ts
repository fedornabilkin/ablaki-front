import { expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import NodeDemo from '../src/components/pages/demo/NodeDemo.vue';
import DemoActions from '../src/components/pages/demo/DemoActions.vue';
import WorldPresenceBadge from '../src/components/pages/world/WorldPresenceBadge.vue';
vi.mock('../src/components/navbar/MobileNav.vue', () => ({ default: { render: () => null } }));

vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'auth/isAuthenticated': false } }) }));
vi.mock('../src/components/pages/demo/SettlementWorld.vue', () => ({ default: { render: () => null } }));
vi.mock('naive-ui', () => ({
  NModal: { props: ['show'], setup: (props: any, { slots }: any) => () => props.show ? slots.default() : null },
  NPopover: {},
}));
vi.mock('../src/components/pages/demo/DemoLandscape.vue', () => ({ default: { render: () => null } }));

clientView(NodeDemo, 'components/pages/demo/NodeDemo.vue');
clientView(DemoActions, 'components/pages/demo/DemoActions.vue');
clientView(WorldPresenceBadge, 'components/pages/world/WorldPresenceBadge.vue');

it('preserves local progress between demo tabs, resets only the current tab and stops the clock on exit', async () => {
  vi.useFakeTimers();
  const variant = ref('settlement');
  const { root, app } = mountView(NodeDemo, () => ({ variant: variant.value }));
  const click = async (label: string) => {
    const button = findView(root, n => n.tag === 'button' && (n.props['aria-label'] === label || viewText(n).trim() === label));
    expect(button, label).toBeDefined();
    expect(button!.props.disabled).toBeFalsy();
    button!.props.onClick();
    await flushView();
  };
  try {
    expect(viewText(root)).toContain('Войдите');
    expect(viewText(root)).not.toContain('Сосновый бор');
    expect(findView(root, n => n.props.to === '/users/login')).toBeDefined();
    expect(vi.getTimerCount()).toBe(0);
    variant.value = 'workshop';
    await flushView();
    await click('Дерево +2');
    await click('Руда +2');
    await click('Плавить');
    await click('Плавить');
    await click('Ковать');
    expect(viewText(root)).toContain('Руда +4');
    variant.value = 'islands';
    await flushView();
    await click('Отправить за 4 Cr');
    await vi.advanceTimersByTimeAsync(6000);
    expect(viewText(root)).toContain('30 Cr');
    await click('Начать заново');
    await click('Сбросить демо');
    expect(viewText(root)).toContain('24 Cr');
    variant.value = 'settlement';
    await flushView();
    expect(vi.getTimerCount()).toBe(0);
    expect(viewText(root)).not.toContain('Пилигрим');
    variant.value = 'workshop';
    await flushView();
    expect(viewText(root)).toContain('Руда +4');
    app.unmount();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
