// Run with: node --test src/app/components/altair/leaders.test.mjs
// Node strips the types from leaders.ts itself, so the test needs no build step. Being .mjs keeps it out of tsc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leaderKnees, LEADER_KNEE, LEADER_STEP } from './leaders.ts';

const label = (left, width, height, to) => ({ left, right: left + width, start: height + 4, to, height });

// A leader's path as segments: down from its label, across at the knee, down to its part (at partY)
function segments(leader, knee, partY) {
  const centre = (leader.left + leader.right) / 2;
  return [
    ['v', centre, leader.start, knee],
    ['h', knee, centre, leader.to],
    ['v', leader.to, knee, partY],
  ];
}

const inside = (x, a, b) => x > Math.min(a, b) + 0.01 && x < Math.max(a, b) - 0.01;
function crosses(s, t) {
  if (s[0] === t[0]) {
    // Two crossing lines on the same height that share a stretch
    if (s[0] !== 'h' || Math.abs(s[1] - t[1]) > 0.01) return false;
    return Math.min(Math.max(s[2], s[3]), Math.max(t[2], t[3])) - Math.max(Math.min(s[2], s[3]), Math.min(t[2], t[3])) > 0.01;
  }
  const [v, h] = s[0] === 'v' ? [s, t] : [t, s];
  return inside(v[1], h[2], h[3]) && inside(h[1], v[2], v[3]);
}

// A deterministic stand-in for Math.random, so a failure can be replayed
function random(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

test('labels over their parts turn just below themselves, as on a wide stage', () => {
  const row = [label(40, 120, 18, 100), label(200, 100, 18, 250), label(340, 160, 36, 420)];
  assert.deepEqual(leaderKnees(row, 1), [22 + LEADER_KNEE, 22 + LEADER_KNEE, 40 + LEADER_KNEE]);
});

test('two labels right of their parts nest instead of sharing a stretch (the phone top row)', () => {
  // Pintle closeout and 6061-T6 manifold at 390 wide: both labels sit right of their parts
  const closeout = label(132, 100, 18, 99);
  const manifold = label(252, 112, 18, 157);
  const [kneeCloseout, kneeManifold] = leaderKnees([closeout, manifold], 1);
  assert.equal(kneeCloseout, 22 + LEADER_KNEE);
  assert.equal(kneeManifold, 22 + LEADER_KNEE + LEADER_STEP);
});

test('a crossing line runs below a taller label it passes under', () => {
  // The fitting's label wraps to three lines; the closeout's leader passes under it on its way left
  const fitting = label(12, 96, 44, 53);
  const closeout = label(116, 100, 18, 93);
  const knees = leaderKnees([fitting, closeout], 1);
  assert.ok(knees[1] >= fitting.start + LEADER_KNEE, `closeout knee ${knees[1]} runs through the fitting label`);
});

test('the row below the engine mirrors the one above', () => {
  const pintle = { left: 34, right: 138, start: 300, to: 135 };
  const fasteners = { left: 154, right: 258, start: 280, to: 190 };
  const knees = leaderKnees([pintle, fasteners], -1);
  assert.ok(knees.every((knee, i) => knee <= [pintle, fasteners][i].start - LEADER_KNEE));
  // The fasteners' crossing line stops short of the pintle's label, so it turns just above its own
  assert.equal(knees[1], fasteners.start - LEADER_KNEE);
});

test('random rows never cross a leader with another or run a crossing line through a label', () => {
  const next = random(20261213);
  for (let trial = 0; trial < 20000; trial++) {
    const count = 2 + Math.floor(next() * 3);
    const parts = Array.from({ length: count }, () => 20 + next() * 350).sort((a, b) => a - b);
    // Labels in the order of their parts, packed onto a 390px stage the way the section packs them
    let x = 12;
    const row = parts.map((to, i) => {
      const width = 60 + next() * 60;
      const left = Math.max(x, Math.min(to - width / 2, 390 - 12 - width * (count - i)));
      x = left + width + 4;
      return label(left, width, 14 + next() * 50, to);
    });
    const knees = leaderKnees(row, 1);
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        for (const s of segments(row[i], knees[i], 260)) {
          for (const t of segments(row[j], knees[j], 260)) {
            assert.ok(!crosses(s, t), `leaders ${i} and ${j} cross in ${JSON.stringify({ row, knees })}`);
          }
        }
      }
      const centre = (row[i].left + row[i].right) / 2;
      const [a, b] = [Math.min(centre, row[i].to), Math.max(centre, row[i].to)];
      for (const other of row) {
        const under = other.left < b && other.right > a;
        assert.ok(!under || knees[i] > other.height, `leader ${i} runs through a label in ${JSON.stringify({ row, knees })}`);
      }
    }
  }
});
