// The reform areas on the sign-in brand panel jostle for position (decision 167): every few seconds
// two of them trade places. `order[i]` is the place of chip i. This lists every arrangement one
// swap away: two different places trade, so the order always changes and every chip keeps exactly
// one place. The page then keeps only the arrangements that fit the list's height, so nothing
// around it moves.
export function swaps(order: readonly number[]): number[][] {
  const out: number[][] = [];
  for (let a = 0; a < order.length; a += 1) {
    for (let b = a + 1; b < order.length; b += 1) {
      const next = [...order];
      next[a] = order[b] as number;
      next[b] = order[a] as number;
      out.push(next);
    }
  }
  return out;
}
