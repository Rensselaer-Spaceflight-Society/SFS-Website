// Routing the part labels' leaders in the Altair section. Kept apart from the component so the rule can be tested
// without a browser (see leaders.test.mjs).

// A label's leader drops this far from it before turning toward its part, and leaders that would share a stretch of
// that turn are this far apart (px)
export const LEADER_KNEE = 10;
export const LEADER_STEP = 8;

// Where each leader in a row turns. A leader runs from the middle of its label's edge (start) away from the row,
// across to its part's x (to), then on to the part. The crossing line stays clear of every label it passes, a phone's
// taller ones included. Where two leaders running the same way would share a stretch of it (on a phone a label can
// sit well to one side of its part), the one reaching further turns nearer the labels and the next one step beyond,
// so they nest instead of running together. `away` is 1 for the row above the engine and -1 for the one below.
export type Leader = { left: number; right: number; start: number; to: number };
export function leaderKnees(leaders: Leader[], away: 1 | -1) {
  const centre = (leader: Leader) => (leader.left + leader.right) / 2;
  const lo = (leader: Leader) => Math.min(leader.to, centre(leader));
  const hi = (leader: Leader) => Math.max(leader.to, centre(leader));
  // How near the row a crossing line from x0 to x1 can run: past the edge of every label above (or below) it
  const clear = (x0: number, x1: number) =>
    leaders.reduce((edge, leader) => (leader.left <= x1 && leader.right >= x0 ? (away > 0 ? Math.max(edge, leader.start) : Math.min(edge, leader.start)) : edge), -away * Infinity);
  const knees = leaders.map((leader) => clear(lo(leader), hi(leader)) + away * LEADER_KNEE);
  for (const way of [-1, 1]) {
    // Leaders running this way, the one reaching furthest that way first
    const run = leaders
      .map((leader, i) => ({ ...leader, i }))
      .filter((leader) => Math.sign(Math.round(leader.to - centre(leader))) === way)
      .sort((a, b) => (a.to - b.to) * -way);
    for (let first = 0; first < run.length; ) {
      // A chain of leaders, each sharing a stretch with the one before
      let last = first;
      while (last + 1 < run.length && (run[last + 1].to - centre(run[last])) * way > 0) last++;
      const chain = run.slice(first, last + 1);
      const base = clear(Math.min(...chain.map(lo)), Math.max(...chain.map(hi)));
      chain.forEach((leader, step) => {
        knees[leader.i] = base + away * (LEADER_KNEE + step * LEADER_STEP);
      });
      first = last + 1;
    }
  }
  return knees;
}
