import { expect, it } from 'vitest';
import { ref } from 'vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import WorldInnOffer from '../src/components/pages/world/WorldInnOffer.vue';

clientView(WorldInnOffer, 'components/pages/world/WorldInnOffer.vue');
it('shows the actual night offer without booking, prioritising an existing paid bed', async () => {
  const offer = ref({ node: 87, capacity: 50, free: 1, price: '1.0000', available: true, booked: false });
  const { root, app } = mountView(WorldInnOffer, () => ({ offer: offer.value }));
  try {
    expect(findView(root, x => x.tag === 'a')?.props.to).toBe('/world/atlas/87');
    expect(findView(root, x => x.tag === 'button')).toBeUndefined();
    expect(viewText(root)).toContain('свободно 1 из 50');
    offer.value.available = false; await flushView();
    expect(viewText(root)).toContain('Недостаточно средств');
    offer.value.free = 0; await flushView();
    expect(viewText(root)).toContain('Свободных мест нет');
    offer.value.booked = true; offer.value.available = true; await flushView();
    expect(viewText(root)).toContain('Ваше место оплачено');
    expect(viewText(root)).not.toContain('Свободных мест нет');
  } finally { app.unmount(); }
});
