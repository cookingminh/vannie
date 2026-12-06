import type { Expense, Settlement } from './types';

/**
 * Equal split of an expense. The remainder (VND has no decimals) goes to the
 * first people in id order, so every device computes the same numbers.
 */
export function splitShares(expense: Pick<Expense, 'amount' | 'shares'>): Map<string, number> {
  const ids = expense.shares.map((s) => s.user_id).sort();
  const out = new Map<string, number>();
  if (ids.length === 0) return out;
  const base = Math.floor(expense.amount / ids.length);
  let rest = expense.amount - base * ids.length;
  for (const id of ids) {
    out.set(id, base + (rest > 0 ? 1 : 0));
    if (rest > 0) rest--;
  }
  return out;
}

export type Balance = {
  userId: string;
  /** Total this person paid for the group. */
  paid: number;
  /** This person's part of all expenses. */
  share: number;
  /** Positive: the group owes them. Negative: they owe the group. Includes settlements. */
  net: number;
};

export function computeBalances(memberIds: string[], expenses: Expense[], settlements: Settlement[]): Balance[] {
  const map = new Map<string, Balance>();
  const get = (id: string) => {
    let b = map.get(id);
    if (!b) {
      b = { userId: id, paid: 0, share: 0, net: 0 };
      map.set(id, b);
    }
    return b;
  };
  memberIds.forEach(get);
  for (const e of expenses) {
    get(e.paid_by).paid += e.amount;
    for (const [id, amt] of splitShares(e)) get(id).share += amt;
  }
  for (const b of map.values()) b.net = b.paid - b.share;
  for (const s of settlements) {
    get(s.from_user).net += s.amount;
    get(s.to_user).net -= s.amount;
  }
  return [...map.values()];
}

export type Transfer = { from: string; to: string; amount: number };

/** Fewest-ish transfers that settle everyone: largest debtor pays largest creditor. */
export function suggestTransfers(balances: Balance[]): Transfer[] {
  const debtors = balances.filter((b) => b.net < 0).map((b) => ({ id: b.userId, amt: -b.net }));
  const creditors = balances.filter((b) => b.net > 0).map((b) => ({ id: b.userId, amt: b.net }));
  debtors.sort((a, b) => b.amt - a.amt);
  creditors.sort((a, b) => b.amt - a.amt);
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i].amt, creditors[j].amt);
    if (amt > 0) out.push({ from: debtors[i].id, to: creditors[j].id, amount: amt });
    debtors[i].amt -= amt;
    creditors[j].amt -= amt;
    if (debtors[i].amt === 0) i++;
    if (creditors[j].amt === 0) j++;
  }
  return out;
}

/**
 * An amount far beyond the plan is most likely a slip on the keypad (an extra 000).
 * Flag it so it gets a second look, without blocking anything.
 */
export function looksOff(amount: number, est: number) {
  return est > 0 ? amount >= 10 * est && amount >= 2_000_000 : amount >= 20_000_000;
}
