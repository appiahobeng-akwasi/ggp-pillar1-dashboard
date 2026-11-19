// The reform areas on the sign-in brand panel jostle for position (decision 167): every few seconds
// two of them trade places. `order[i]` is the place of chip i. This picks the next arrangement: two
// different places swap, so the order always changes and every chip keeps exactly one place.
export function nextOrder(order: readonly number[], rand: () => number = Math.random): number[] {
  const next = [...order];
  if (next.length < 2) return next;
  const a = Math.min(next.length - 1, Math.floor(rand() * next.length));
  let b = Math.min(next.length - 2, Math.floor(rand() * (next.length - 1)));
  if (b >= a) b += 1;
  const swap = next[a] as number;
  next[a] = next[b] as number;
  next[b] = swap;
  return next;
}
