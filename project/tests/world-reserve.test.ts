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
