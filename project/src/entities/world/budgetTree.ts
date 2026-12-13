import { creditAmount, creditUnits } from './credits';

export interface GrantTarget { id: number; name: string; parent_id: number | null }
export interface ChildBalances { budget: string; available: string; levels: number[]; first?: string; firstTwo?: string }
interface Balance { budget: bigint; available: bigint }
interface BudgetVisitor<T> {
  visit(node: BudgetNode, depth: number, children: T[]): T;
}
const invalid = (): never => { throw new Error('invalid-budget-tree'); };
const decimal = (units: bigint) => `${units / 10000n}.${String(units % 10000n).padStart(4, '0')}`;

/** One object, one own balance. Traversal never depends on which rows are expanded. */
export class BudgetNode {
  private constructor(
    readonly id: number, readonly name: string, readonly own: Balance, readonly children: readonly BudgetNode[],
  ) {}

  static parse(value: unknown): BudgetNode {
    const seen = new Set<number>();
    function build(raw: unknown, depth: number): BudgetNode {
      if (!raw || typeof raw !== 'object' || depth > 32) return invalid();
      const row = raw as Record<string, unknown>, id = row.id;
      if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > 2147483647 || seen.has(id)
        || typeof row.name !== 'string' || row.name.length > 255 || !Array.isArray(row.children)) return invalid();
      seen.add(id);
      const budget = creditUnits(creditAmount(row.budget)), available = creditUnits(creditAmount(row.available));
      if (available > budget) return invalid();
      return new BudgetNode(id, row.name, { budget, available }, row.children.map(child => build(child, depth + 1)));
    }
    return build(value, 0);
  }

  accept<T>(visitor: BudgetVisitor<T>, depth = 0): T {
    return visitor.visit(this, depth, this.children.map(child => child.accept(visitor, depth + 1)));
  }
}

class BalanceVisitor implements BudgetVisitor<Balance> {
  readonly totals = new Map<number, string>();
  readonly levels: bigint[] = [];

  visit(node: BudgetNode, depth: number, children: Balance[]): Balance {
    this.levels[depth] = (this.levels[depth] ?? 0n) + node.own.available;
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
    levels: visitor.levels.slice(1).map((_, i) => i + 1),
    first: decimal(visitor.levels[1]),
    firstTwo: decimal(visitor.levels[1] + (visitor.levels[2] ?? 0n)),
  } : null;
  return { root, totals: visitor.totals, children };
}

export type BudgetBranch = ReturnType<typeof budgetBranch>;
interface Row { id: number; name: string; depth: number; branch: boolean; total?: string }

export class BudgetRowsVisitor implements BudgetVisitor<Row[]> {
  constructor(private readonly expanded: ReadonlySet<number>, private readonly totals?: ReadonlyMap<number, string>) {}

  visit(node: BudgetNode, depth: number, children: Row[][]): Row[] {
    if (!depth) return children.flat();
    const row = { id: node.id, name: node.name, depth: depth - 1, branch: !!children.length, total: this.totals?.get(node.id) };
    return this.expanded.has(node.id) ? [row, ...children.flat()] : [row];
  }
}

/** Adapt older responses that contain only eligible recipients. No balances are displayed for them. */
export function recipientTree(source: number, targets: GrantTarget[]): BudgetNode {
  const empty = { budget: '0.0000', available: '0.0000' };
  interface Recipient { id: number; name: string; children: Recipient[] }
  const root: Recipient = { ...empty, id: source, name: '', children: [] };
  const nodes = new Map([[source, root]]);
  for (const target of targets) {
    if (nodes.has(target.id)) return invalid();
    nodes.set(target.id, { ...empty, ...target, children: [] });
  }
  for (const target of targets) {
    const parent = nodes.get(target.parent_id ?? source);
    if (!parent || target.parent_id === source) return invalid();
    parent.children.push(nodes.get(target.id)!);
  }
  const tree = BudgetNode.parse(root);
  const size = tree.accept<number>({ visit: (_node, _depth, children) => 1 + children.reduce((sum, n) => sum + n, 0) });
  return size === nodes.size ? tree : invalid();
}
