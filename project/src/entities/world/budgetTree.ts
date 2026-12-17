import { creditAmount, creditUnits } from './credits';

export interface GrantTarget { id: number; name: string }
export interface ChildBalances { budget: string; available: string; first: string; firstTwo: string }
interface Balance { budget: bigint; available: bigint }
interface BudgetVisitor<T> {
  visit(node: BudgetNode, depth: number, children: T[]): T;
}
const invalid = (): never => { throw new Error('invalid-budget-tree'); };
const decimal = (units: bigint) => `${units / 10000n}.${String(units % 10000n).padStart(4, '0')}`;

/** One object, one own balance. Traversal never depends on which rows are expanded. */
export class BudgetNode {
  private constructor(
    readonly id: number, readonly name: string, readonly canReceive: boolean, readonly own: Balance, readonly children: readonly BudgetNode[],
  ) {}

  static parse(value: unknown): BudgetNode {
    const seen = new Set<number>();
    function build(raw: unknown, depth: number): BudgetNode {
      if (!raw || typeof raw !== 'object' || depth > 32) return invalid();
      const row = raw as Record<string, unknown>, id = row.id;
      if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > 2147483647 || seen.has(id)
        || typeof row.can_receive !== 'boolean' || (depth === 0 && row.can_receive) || typeof row.name !== 'string' || row.name.length > 255 || !Array.isArray(row.children)) return invalid();
      seen.add(id);
      const budget = creditUnits(creditAmount(row.budget)), available = creditUnits(creditAmount(row.available));
      if (available > budget) return invalid();
      return new BudgetNode(id, row.name, row.can_receive, { budget, available }, row.children.map(child => build(child, depth + 1)));
    }
    return build(value, 0);
  }

  accept<T>(visitor: BudgetVisitor<T>, depth = 0): T {
    return visitor.visit(this, depth, this.children.map(child => child.accept(visitor, depth + 1)));
  }
}

class BalanceVisitor implements BudgetVisitor<Balance> {
  readonly totals = new Map<number, string>();
  first = 0n;
  second = 0n;
  hasRecipients = false;

  visit(node: BudgetNode, depth: number, children: Balance[]): Balance {
    if (depth === 1) this.first += node.own.available;
    if (depth === 2) this.second += node.own.available;
    if (node.canReceive) this.hasRecipients = true;
    const total = { ...node.own };
    for (const child of children) {
      total.budget += child.budget;
      total.available += child.available;
    }
    this.totals.set(node.id, decimal(total.budget));
    return total;
  }
}

export function budgetBranch(value: unknown, id: number, own: { budget: string; available: string }) {
  const root = BudgetNode.parse(value);
  if (root.id !== id || root.own.budget !== creditUnits(own.budget) || root.own.available !== creditUnits(own.available)) return invalid();
  const visitor = new BalanceVisitor(), total = root.accept(visitor);
  const children: ChildBalances | null = root.children.length ? {
    budget: decimal(total.budget - root.own.budget),
    available: decimal(total.available - root.own.available),
    first: decimal(visitor.first),
    firstTwo: decimal(visitor.first + visitor.second),
  } : null;
  return { root, totals: visitor.totals, hasRecipients: visitor.hasRecipients, children };
}

export type BudgetBranch = ReturnType<typeof budgetBranch>;
interface Row { id: number; name: string; depth: number; branch: boolean; canReceive: boolean; total: string }

export class BudgetRowsVisitor implements BudgetVisitor<Row[]> {
  constructor(private readonly expanded: ReadonlySet<number>, private readonly totals: ReadonlyMap<number, string>) {}

  visit(node: BudgetNode, depth: number, children: Row[][]): Row[] {
    if (!depth) return children.flat();
    const row = { id: node.id, name: node.name, depth: depth - 1, branch: !!children.length, canReceive: node.canReceive, total: this.totals.get(node.id)! };
    return this.expanded.has(node.id) ? [row, ...children.flat()] : [row];
  }
}
