/**
 * How evenly a room shares the talking.
 *
 * `effective` is e to the entropy of everyone's share: the number of equally
 * talkative people who would be as spread out. Ten people of whom three do the
 * talking come out near 3.
 */
export interface Balance {
  /** people who said anything */
  active: number;
  /** 1 … active; NaN when too little was said to tell */
  effective: number;
}

const MIN_MESSAGES = 30;

export function balanceOf(counts: ArrayLike<number>): Balance {
  let total = 0;
  let active = 0;
  for (let s = 0; s < counts.length; s++) {
    total += counts[s];
    if (counts[s] > 0) active++;
  }
  if (total < MIN_MESSAGES) return { active, effective: Number.NaN };
  let entropy = 0;
  for (let s = 0; s < counts.length; s++) {
    if (counts[s] > 0) entropy -= (counts[s] / total) * Math.log(counts[s] / total);
  }
  return { active, effective: Math.exp(entropy) };
}
