import WorldFreight from '../src/components/pages/world/WorldFreight.vue';
import WorldPantry from '../src/components/pages/world/WorldPantry.vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import WorldKitchenPanel from '../src/components/pages/world/WorldKitchenPanel.vue';
import WorldHelpHint from '../src/components/pages/world/WorldHelpHint.vue';
const mocks = vi.hoisted(() => ({ load: vi.fn(), runner: null as any }));
vi.mock('naive-ui', () => {
  const block = (tag: string) => ({ setup: (_: unknown, { slots, attrs }: any) => () => h(tag, attrs, slots.default?.()) });
  return { NButton: block('button'), NAlert: block('aside'), NSpin: block('span'), NPopover: block('div') };
});
vi.mock('../src/services/api/worldKitchen', () => ({ loadKitchen: mocks.load }));
vi.mock('../src/hooks/useSimpleWorldCommand', () => ({ useSimpleWorldCommand: () => mocks.runner }));
vi.mock('../src/services/api/world', () => ({ worldError: () => 'Ошибка загрузки' }));
clientView(WorldKitchenPanel, 'components/pages/world/WorldKitchenPanel.vue');
clientView(WorldFreight, 'components/pages/world/WorldFreight.vue');
clientView(WorldPantry, 'components/pages/world/WorldPantry.vue');
clientView(WorldHelpHint, 'components/pages/world/WorldHelpHint.vue');
const state = () => ({ nodeId: 12, serverTime: 1000, used: false, current: { code: 'breakfast', name: 'Завтрак', startsAt: 900, endsAt: 1002 }, next: { code: 'lunch', name: 'Обед', startsAt: 2000, endsAt: 2500 },
  health: { hp: 70, maximum: 100, revision: 4, foods: [{ code: 'carrot', name: 'Морковь', quantity: 2, kitchenRestore: 15 }] } });
let app: { unmount: () => void } | undefined;
beforeEach(() => {
  vi.useFakeTimers(); vi.resetAllMocks();
  mocks.runner = { busy: ref(false), travelNode: ref(null), pending: ref(null), error: ref(''), submit: vi.fn(), retry: vi.fn() };
  mocks.load.mockResolvedValue(state());
});
afterEach(() => { app?.unmount(); app = undefined; vi.useRealTimers(); });
function mount() { const view = mountView(WorldKitchenPanel, () => ({ nodeId: 12, owner: 1, session: 1, writable: true })); app = view.app; return view; }
describe('kitchen serving hours', () => {
  it('shows an exact share before an explicit order and sends no account or amount', async () => {
    const token = 'a'.repeat(64);
    const order = { price: '12.5000', fare: '1.6250', total: '14.1250', token, expiresAt: 20000 };
    const trip = { state: 'loading', fee: '3.2500', quantity: 1, distance: 4210100, seconds: 2807, until: 2000, order };
    mocks.load.mockResolvedValue({ ...state(), freight: { trip } });
    const view = mount(); await flushView();
    expect(viewText(view.root)).toContain('дорога 1.625 Cr');
    expect(mocks.runner.submit).not.toHaveBeenCalled();
    mocks.runner.submit.mockResolvedValueOnce({ pantry_action: 'book' });
    findView(view.root, n => n.tag === 'button' && viewText(n) === 'Заказать за 14.125 Cr')!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('economy/food', { kitchen_node_id: 12, code: 'dry-carrot', action: 'book', token });
  });
  it('confirms a physical pair or a meal with the server terms only', async () => {
    const order = { token: 'c'.repeat(64), expiresAt: 2000, price: '5.0000' };
    const meal = { ...order, token: 'a'.repeat(64), price: '4.0100' };
    mocks.load.mockResolvedValue({ ...state(), pantry: { count: 0, capacity: 36, reserve: { order, meal, roots: 2, liquid: '5.0000' } } });
    const view = mount(); await flushView();
    expect(viewText(view.root)).toContain('Общественный запас · 1 порц.');
    expect(mocks.runner.submit).not.toHaveBeenCalled();
    for (const [action, text, quote] of [['deliver','Сдать 2 шт. · +5 Cr',order],['serve','Поесть · −4.01 Cr',meal]] as const) {
      mocks.runner.submit.mockResolvedValueOnce({ pantry_action: action, paid_cr: quote.price });
      findView(view.root, n => n.tag === 'button' && viewText(n) === text)!.props.onClick(); await flushView();
      expect(mocks.runner.submit).toHaveBeenLastCalledWith('economy/food', { kitchen_node_id: 12, code: 'dry-carrot', action, token: quote.token });
    }
  });
  it('keeps backpack food when the counter runs out and removes an expired purchase', async () => {
    mocks.load.mockResolvedValueOnce({ ...state(), stock: { available: 0, own: false, expiresAt: null } });
    const view = mount(); await flushView();
    expect(viewText(view.root)).toContain('Готовых порций пока нет');
    expect(viewText(view.root)).toContain('Поесть');
    mocks.load.mockResolvedValue({ ...state(), stock: { available: 1, own: false, expiresAt: 1001 },
      offer: { code: 'carrot', name: 'Морковь', price: '8.0000', restore: 15 } });
    findView(view.root, n => n.tag === 'button' && viewText(n) === 'Проверить наличие')!.props.onClick(); await flushView();
    expect(viewText(view.root)).toContain('В наличии 1');
    await vi.advanceTimersByTimeAsync(1500); await flushView();
    expect(viewText(view.root)).not.toContain('Купить и поесть');
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('sends the selected kitchen and health revision, then shows the accepted meal', async () => {
    const view = mount(); await flushView();
    mocks.runner.submit.mockResolvedValue({}); mocks.load.mockResolvedValue({ ...state(), used: true });
    findView(view.root, n => n.tag === 'button' && viewText(n) === 'Поесть')!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('economy/food', { code: 'carrot', health_revision: 4, kitchen_node_id: 12 });
    expect(viewText(view.root)).toContain('Порция списана из рюкзака');
    expect(findView(view.root, n => n.tag === 'button' && viewText(n) === 'Поесть')!.props.disabled).toBe(true);
  });
  it('offers a paid meal to a visitor with no backpack portions and keeps the accepted price and window on the command', async () => {
    const menu = { ...state(), offer: { code: 'carrot', name: 'Печёная морковь', price: '8.1250', restore: 15 },
      health: { ...state().health, foods: [{ ...state().health.foods[0], quantity: 0 }] } };
    mocks.load.mockResolvedValue(menu);
    const view = mount(); await flushView();
    const buyButton = () => findView(view.root, n => n.tag === 'button' && viewText(n) === 'Купить и поесть')!;
    expect(viewText(view.root)).toContain('8.125 Cr за порцию');
    expect(buyButton().props.disabled).toBe(false);
    expect(findView(view.root, n => n.tag === 'button' && viewText(n) === 'Поесть')!.props.disabled).toBe(true);
    mocks.runner.submit.mockResolvedValue({ paid_cr: '8.1250' });
    mocks.load.mockResolvedValue({ ...menu, used: true });
    buyButton().props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('economy/food', { code: 'carrot', health_revision: 4, kitchen_node_id: 12, purchase: { starts_at: 900, unit_price: '8.1250' } });
    expect(viewText(view.root)).toContain('Оплачено 8.125 Cr');
    expect(buyButton().props.disabled).toBe(true);
  });
  it('counts down without requests and refreshes once when the serving window ends', async () => {
    const view = mount(); await flushView();
    mocks.load.mockResolvedValue({ ...state(), serverTime: 1002, current: null });
    await vi.advanceTimersByTimeAsync(1000); await flushView(); expect(mocks.load).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1000); await flushView(); expect(mocks.load).toHaveBeenCalledTimes(2);
    expect(viewText(view.root)).toContain('Сейчас перерыв'); expect(viewText(view.root)).toContain('00:16:38');
    await vi.advanceTimersByTimeAsync(1000); await flushView(); expect(viewText(view.root)).toContain('00:16:37'); expect(mocks.load).toHaveBeenCalledTimes(2);
  });
  it('backs off after a failed boundary refresh and clears timers on unmount', async () => {
    const view = mount(); await flushView(); mocks.load.mockRejectedValue(new Error('offline'));
    await vi.advanceTimersByTimeAsync(5000); await flushView(); expect(mocks.load).toHaveBeenCalledTimes(2);
    expect(viewText(view.root)).toContain('Повторить загрузку кухни');
    view.app.unmount(); app = undefined; await vi.advanceTimersByTimeAsync(20000); expect(mocks.load).toHaveBeenCalledTimes(2);
  });
});

describe('private food reserve', () => {
  const pantry = { count: 0, capacity: 36, space: 36, first: null, job: null, offer: null,
    dry: { roots: 10, price: '50.0000', terms: 'a'.repeat(64) } };
  it('uses a date for a long shelf life instead of thousands of hours', async () => {
    mocks.load.mockResolvedValue({ ...state(), pantry: { ...pantry, offer: {
      expiresAt: 1000 + 365 * 86400, price: '12.5000', token: 'b'.repeat(64) } } });
    const view = mount(); await flushView();
    expect(viewText(view.root)).toContain('до ');
    expect(viewText(view.root)).not.toContain('8760:');
  });
  it('sends only the walk quote, hides spending in transit and can release the original lots', async () => {
    const quote = 'c'.repeat(64), trip = 'd'.repeat(32);
    mocks.load.mockResolvedValue({ ...state(), pantry: { ...pantry, cargo: {
      state: 'offer', token: quote, expiresAt: 4000, seconds: 15 } } });
    const view = mount(); await flushView();
    const button = (label: string) => findView(view.root, n => n.tag === 'button' && viewText(n) === label);
    expect(button('Начать сушку')).toBeFalsy();
    mocks.load.mockResolvedValue({ ...state(), pantry: { ...pantry, dry: { roots: 10, problem: 'IN_TRANSIT' },
      cargo: { state: 'walking', token: trip, expiresAt: 4000, arrivesAt: 1015 } } });
    mocks.runner.submit.mockResolvedValue({ pantry_action: 'carry' });
    button('Отнести на сушку · 15 с')!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('economy/food', { kitchen_node_id: 12, code: 'dry-carrot', action: 'carry', token: quote });
    expect(viewText(view.root)).toContain('В пути');
    expect(button('Начать сушку')).toBeFalsy();
    mocks.runner.submit.mockResolvedValue({ pantry_action: 'cancel' });
    button('Снять резерв')!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenLastCalledWith('economy/food', { kitchen_node_id: 12, code: 'dry-carrot', action: 'cancel', token: trip });
  });
  it('sends only the server offer and waits for explicit confirmation', async () => {
    mocks.load.mockResolvedValue({ ...state(), pantry });
    const view = mount(); await flushView();
    const action = (label: string) => findView(view.root, n => n.tag === 'button' && viewText(n) === label);
    expect(viewText(view.root)).toContain('Сухой запас');
    mocks.load.mockResolvedValue({ ...state(), pantry: { ...pantry, dry: null, job: {
      intent: 'dry', price: '50.0000', token: 'b'.repeat(32), readyAt: 1001 } } });
    mocks.runner.submit.mockResolvedValue({ pantry_action: 'dry' });
    action('Начать сушку')!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('economy/food', { kitchen_node_id: 12, code: 'dry-carrot', action: 'dry', token: 'a'.repeat(64) });
    expect(viewText(view.root)).toContain('Отменить');
    await vi.advanceTimersByTimeAsync(1200); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledTimes(1);
    action('Списать 10 и получить 4')!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenLastCalledWith('economy/food', { kitchen_node_id: 12, code: 'dry-carrot', action: 'finish', token: 'b'.repeat(32) });
  });
});
