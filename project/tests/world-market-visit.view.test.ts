import { describe, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import WorldTravel from '../src/components/pages/world/WorldTravel.vue';
import WorldTravelNotice from '../src/components/pages/world/WorldTravelNotice.vue';
import WorldMarketPanel from '../src/components/pages/world/WorldMarketPanel.vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import { worldMapIcon } from '../src/entities/world/types';
import { narrateActivity } from '../src/entities/world/activityStory';
import { parseActivity } from '../src/services/api/worldActivity';

const calls = vi.hoisted(() => ({ load: vi.fn(), submit: vi.fn() }));
vi.mock('../src/services/api/worldMarket', async importOriginal => ({
  ...await importOriginal<typeof import('../src/services/api/worldMarket')>(), loadMarket: calls.load,
}));
vi.mock('../src/hooks/useSimpleWorldCommand', () => ({ useSimpleWorldCommand: () => ({
  busy: ref(false), travelNode: ref(null), error: ref(''), pending: ref(null), submit: calls.submit,
}) }));
vi.mock('naive-ui', async importOriginal => {
  const block = (tag: string) => ({ setup: (_: unknown, { slots, attrs }: any) => () => h(tag, attrs, slots.default?.()) });
  return { ...await importOriginal<typeof import('naive-ui')>(), NAlert: block('aside'), NSpin: block('span'), NButton: block('button'), NInputNumber: block('input'), NInput: block('input'),
    NPopover: { setup: (_: unknown, { slots, attrs }: any) => () => h('aside', [slots.trigger?.(), attrs.show && slots.default?.()]) } };
});
vi.mock('../src/hooks/useWorldPresence', () => ({
  worldTravelKey: Symbol(), useWorldPresence: () => ({ current: ref(null), error: ref('') }),
}));
clientView(WorldTravelNotice, 'components/pages/world/WorldTravelNotice.vue');
clientView(WorldTravel, 'components/pages/world/WorldTravel.vue');
clientView(WorldMarketPanel, 'components/pages/world/WorldMarketPanel.vue');

describe('city market building', () => {
  it('lets a visitor inspect offers while travelling and buy on arrival', async () => {
    const isHere = ref(false);
    const item = { inventoryId: 31, name: 'Камень', quantity: 3, icon: 'cube', buy: '1.5000', sell: '0.5000', bid: '0.6000' };
    calls.load.mockResolvedValue({ cityId: 4, buy: [item], sell: [], version: 7, buyRemaining: 2, maximum: 10, nextDelivery: Math.floor(Date.now() / 1000) + 1800, fees: {} });
    const view = mountView(WorldMarketPanel, () => ({ owner: 8, nodeId: 72, session: 1, writable: true, isHere: isHere.value }));
    try {
      await flushView();
      expect(calls.load).toHaveBeenCalledWith(72);
      expect(viewText(view.root)).toContain('До рейса со складов');
      expect(viewText(view.root)).toContain('дойдите до рынка');
      findView(view.root, n => n.tag === 'button' && n.props.class === 'market-tile')!.props.onClick();
      await flushView();
      const confirmation = () => findView(view.root, n => n.tag === 'button' && n.props.type === 'primary' && n.props.loading !== undefined)!;
      expect(confirmation().props.disabled).toBe(true);
      await confirmation().props.onClick();
      expect(calls.submit).not.toHaveBeenCalled();
      isHere.value = true;
      await flushView();
      expect(confirmation().props.disabled).toBe(false);
      await confirmation().props.onClick();
      expect(calls.submit).toHaveBeenCalledWith('markets/72/trade', { direction: 'buy', inventory_id: 31, quantity: 1, unit_price_cr: '1.5000', profile_version: 7 });
    } finally { view.app.unmount(); }
  });
  it('marks the building on the map and narrates its facts', () => {
    expect(worldMapIcon({ type: 'BUILDING', extensions: ['market'] })).toBe('store');
    expect(worldMapIcon({ type: 'BUILDING' })).toBe('house');
    const fact = { id: 'm', cursor: 9, version: 1, server_time: 100, node_id: 72, world_id: 1,
      node_name: 'Городской рынок', actor: { id: 8, name: 'demix' }, items: [{ code: 'stone', name: 'Камень', quantity: 2 }] };
    for (const [type, text] of [['opened', 'открылся рынок'], ['restocked', 'два камня'], ['bought', 'demix забрал покупку'], ['sold', 'demix продал товар']]) {
      expect(narrateActivity(parseActivity({ ...fact, type: 'world.market.' + type }))).toContain(text);
    }
  });
});

it('keeps archive market orders inside the daily credit allowance even with operations left', async () => {
  calls.submit.mockClear();
  const item = { inventoryId: 31, name: 'Камень', quantity: 3, icon: 'cube', buy: '1.5000', sell: '0.5000', bid: '0.6000' };
  calls.load.mockResolvedValue({ cityId: 4, buy: [item], sell: [item], version: 7, buyRemaining: 2, sellRemaining: 4,
    maximum: 10, daily: { spent: '9.0000', maximum: '10.0000' }, sellGrossRemaining: '0.5999', reserve: '100.0000' });
  const view = mountView(WorldMarketPanel, () => ({ owner: 8, nodeId: 72, session: 1, writable: true, isHere: true }));
  try {
    await flushView();
    for (const mode of ['Купить', 'Продать']) {
      findView(view.root, n => n.tag === 'button' && viewText(n) === mode)!.props.onClick();
      await flushView();
      findView(view.root, n => n.tag === 'button' && n.props.class === 'market-tile')!.props.onClick();
      await flushView();
      const confirmation = findView(view.root, n => n.tag === 'button' && n.props.loading !== undefined && n.props.type === 'primary')!;
      expect(confirmation.props.disabled).toBe(true);
      expect(viewText(view.root)).toContain('дневного лимита');
      await confirmation.props.onClick();
    }
    expect(calls.submit).not.toHaveBeenCalled();
  } finally { view.app.unmount(); }
});
