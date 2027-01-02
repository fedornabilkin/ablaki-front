import { describe, expect, it } from 'vitest';
import { parsePantry } from '../src/services/api/worldPantry';
const empty = { count: 0, capacity: 36, space: 36, dry: { roots: 0, problem: 'SOURCE_SHORT' } };
const meal = { token: 'a'.repeat(64), expires_at: 2000, price: '4.2500' };
const parse = (roots: number, liquid = '0.0000', order?: unknown) =>
  parsePantry({ ...empty, reserve: { roots, meal, liquid, order } });
describe('district reserve', () => {
  it('supports a prior server and a funded pair without available cash', () => {
    expect(parsePantry(empty)?.reserve).toBeUndefined();
    expect(parse(2)?.reserve?.meal).toEqual({ token: meal.token, expiresAt: 2000, price: '4.2500' });
  });
  it('rejects an odd count, meal without stock, unfunded or malformed offer', () => {
    expect(() => parse(3)).toThrow();
    expect(() => parse(0)).toThrow();
    expect(() => parse(2,'0.0000',meal)).toThrow();
    expect(() => parse(2,'5.0000',{ ...meal, token: 'no' })).toThrow();
  });
});

describe('paid kitchen cargo', () => {
  const dry = { roots: 10, terms: 'b'.repeat(64), price: '25.0000' };
  const offer = { ...meal, price: dry.price, state: 'offer', seconds: 30 };
  it('allows a previous response but binds a route offer to the current price', () => {
    expect(parsePantry({ ...empty, dry })?.cargo).toBeUndefined();
    expect(parsePantry({ ...empty, dry, cargo: offer })?.cargo?.state).toBe('offer');
    expect(() => parsePantry({ ...empty, dry, cargo: { ...offer, price: '24.0000' } })).toThrow();
  });
  it('rejects mixed phases, a copied quote in place of a ticket or a stale ETA', () => {
    const walking = { state: 'walking', token: 'e'.repeat(32), arrives_at: 1300, expires_at: 1400 };
    const current = { ...empty, dry: { roots: 10, problem: 'IN_TRANSIT' } };
    expect(parsePantry({ ...current, cargo: walking })?.cargo?.state).toBe('walking');
    expect(() => parsePantry({ ...empty, dry, cargo: walking })).toThrow();
    expect(() => parsePantry({ ...current, cargo: { ...walking, token: offer.token } })).toThrow();
    expect(() => parsePantry({ ...current, cargo: { ...walking, expires_at: 1300 } })).toThrow();
  });
});
