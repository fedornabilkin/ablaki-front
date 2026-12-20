import { describe, expect, it } from 'vitest';
import { advance, complete, craft, gather, newDemo, send, travel, walk } from '../src/entities/demo/node';

describe('node demos', () => {
  it('finishes a walk just once, including after a delayed tick', () => {
    const d = newDemo('workshop');
    travel(d, 1);
    travel(d, 2);
    advance(d, walk);
    expect(d.here).toBe(true);
    advance(d, walk + 1);
    advance(d, walk + 2);
    expect(d).toMatchObject({ here: false, arriving: 0 });
    travel(d, 30);
    advance(d, 100);
    expect(d.here).toBe(true);
  });

  it('smelts only with enough ore and doubles mining only after forging a pick', () => {
    const d = newDemo('workshop');
    craft(d, 'pick');
    craft(d, 'bar');
    craft(d, 'bar');
    expect(d).toMatchObject({ pick: false, bars: 1, wood: 1, stone: 0 });
    gather(d, 1);
    expect(d.stone).toBe(2);
    craft(d, 'bar');
    craft(d, 'pick');
    expect(complete(d)).toBe(false);
    gather(d, 0);
    craft(d, 'pick');
    gather(d, 1);
    expect(d).toMatchObject({ bars: 0, wood: 0, stone: 4 });
    expect(complete(d)).toBe(true);
  });

  it('charges on departure and settles the original cargo exactly once on arrival', () => {
    const d = newDemo('islands');
    d.quantity = 4;
    send(d, 1, 10);
    d.quantity = 2;
    send(d, 0, 11);
    advance(d, 17);
    expect(d).toMatchObject({ coins: 8, profit: 0, delivered: 0 });
    advance(d, 18);
    advance(d, 90);
    expect(d).toMatchObject({ coins: 44, profit: 20, delivered: 1, voyage: null });
    expect(complete(d)).toBe(true);
  });

  it('rejects invalid quantities and unaffordable voyages', () => {
    const d = newDemo('islands');
    d.coins = 3;
    for (const amount of [-1, 0, 0.5, 2, 6]) {
      d.quantity = amount;
      send(d, 0, 0);
    }
    expect(d).toMatchObject({ coins: 3, voyage: null });
  });
});
