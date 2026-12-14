import { describe, expect, it } from 'vitest';
import { budgetBranch, BudgetNode, BudgetRowsVisitor, recipientTree } from '../src/entities/world/budgetTree';

const object = (id: number, budget: string, available = budget, children: unknown[] = []) => ({
  id, name: String(id), budget, available, children,
});

describe('object budget tree', () => {
  it('counts each own balance exactly once across branches, including reserved and unprovisioned objects', () => {
    const raw = object(1, '120.0000', '100.0000', [
      object(2, '0.0000', '0.0000', [object(3, '1.0001', '0.0001', [object(4, '2.1234')])]),
      object(5, '7.0000', '6.0000'),
    ]);
    const { root, totals, children } = budgetBranch(raw, 1, raw);
    expect(children).toEqual({ budget: '10.1235', available: '8.1235', first: '6.0000', firstTwo: '6.0001', levels: [1, 2, 3] });
    expect(totals.get(1)).toBe('130.1235');
    const rows = (expanded: number[]) => root.accept(new BudgetRowsVisitor(new Set(expanded), totals))
      .map(row => [row.id, row.depth, row.total]);
    expect(rows([])).toEqual([[2, 0, '3.1235'], [5, 0, '7.0000']]);
    expect(rows([2, 3])).toEqual([[2, 0, '3.1235'], [3, 1, '3.1235'], [4, 2, '2.1234'], [5, 0, '7.0000']]);
  });
  it('sums beyond a single wallet without rounding to a JS number', () => {
    const raw = object(1, '0.0000', '0.0000', [object(2, '900000000000000.0000'), object(3, '0.0001')]);
    expect(budgetBranch(raw, 1, raw).children?.budget).toBe('900000000000000.0001');
    expect(budgetBranch(raw.children[0], 2, object(2, '900000000000000.0000')).children).toBeNull();
  });
  it('rejects duplicate or cyclic IDs, mismatched roots, invalid amounts and excessive depth', () => {
    const root = object(1, '0.0000');
    expect(() => budgetBranch(root, 2, root)).toThrow();
    expect(() => budgetBranch(root, 1, object(1, '0.0001'))).toThrow();
    expect(() => BudgetNode.parse(object(1, '0.0000', '0.0001'))).toThrow();
    const duplicate = object(2, '1.0000');
    expect(() => BudgetNode.parse({ ...root, children: [duplicate, duplicate] })).toThrow();
    root.children.push(root);
    expect(() => BudgetNode.parse(root)).toThrow();
    let deep = object(34, '0.0000');
    for (let id = 33; id > 0; id--) deep = object(id, '0.0000', '0.0000', [deep]);
    expect(() => BudgetNode.parse(deep)).toThrow();
    expect(() => recipientTree(1, [{ id: 2, name: '2', parent_id: 2 }])).toThrow();
  });
});
