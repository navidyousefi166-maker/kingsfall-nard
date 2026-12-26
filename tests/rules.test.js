import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  pips,
  legal,
  moves,
  apply,
  remaining,
  side,
  diceFor,
  winType,
  chooseMove,
} from "../rules.js";

function empty() {
  return { p: Array(24).fill(0), bar: [0, 0], off: [0, 0] };
}
test("opening geometry and doubles", () => {
  const b = initial();
  assert.equal(pips(b, 1), 167);
  assert.equal(pips(b, -1), 167);
  assert.deepEqual(diceFor(3, 3), [3, 3, 3, 3]);
  assert.deepEqual(diceFor(6, 1), [6, 1]);
  for (const d of [0, 7, 1.2, NaN]) assert.deepEqual(moves(b, 1, d), []);
});
test("hit, compulsory bar entry, blocked points, immutable transition", () => {
  const b = empty();
  b.p[2] = 1;
  b.p[0] = -1;
  b.p[1] = 2;
  b.p[5] = -3;
  const hit = apply(b, 1, { from: 2, to: 0, d: 2 });
  assert.equal(hit.p[0], 1);
  assert.equal(hit.bar[1], 1);
  assert.equal(b.bar[1], 0);
  assert.deepEqual(moves(hit, -1, 2), []);
  assert.deepEqual(moves(hit, -1, 1), [{ from: 24, to: 0, d: 1 }]);
  assert.deepEqual(apply(hit, -1, moves(hit, -1, 1)[0]).bar, [1, 0]);
});
test("bearing off forbids overshoot except farthest and requires home", () => {
  const b = empty();
  b.p[2] = 1;
  b.p[4] = 1;
  b.p[6] = 1;
  assert.ok(!moves(b, 1, 3).some((m) => m.to === 25));
  b.p[6] = 0;
  assert.deepEqual(moves(b, 1, 6), [{ from: 4, to: 25, d: 6 }]);
  assert.equal(moves(b, 1, 3)[0].to, 25);
});
test("mandatory use beats high priority, then prefer larger die if only one usable", () => {
  const b = empty();
  b.p[4] = 1;
  assert.deepEqual(legal(b, 1, [3, 5]), [{ from: 4, to: 1, d: 3 }]);
  b.p[4] = 0;
  b.p[0] = 1;
  assert.deepEqual(legal(b, 1, [3, 5]), [{ from: 0, to: 25, d: 5 }]);
  b.bar[0] = 1;
  b.p[18] = -2;
  b.p[20] = -2;
  assert.deepEqual(legal(b, 1, [4, 6]), []);
});
test("single, gammon, backgammon from either direction", () => {
  for (const t of [1, -1]) {
    const b = empty();
    b.off[side(t)] = 15;
    b.off[side(-t)] = 1;
    assert.equal(winType(b, t), 1);
    b.off[side(-t)] = 0;
    assert.equal(winType(b, t), 2);
    b.bar[side(-t)] = 1;
    assert.equal(winType(b, t), 3);
    b.bar[side(-t)] = 0;
    b.p[t === 1 ? 5 : 18] = -t;
    assert.equal(winType(b, t), 3);
  }
});
test("AI self-play preserves each set of 15, returns legal moves and reaches victory", () => {
  let b = initial(),
    t = 1,
    seed = 12;
  const roll = () => 1 + ((seed = (seed * 16807) % 2147483647) % 6);
  for (let turn = 0; turn < 500 && !b.off.includes(15); turn++) {
    let ds = diceFor(roll(), roll());
    while (ds.length) {
      const options = legal(b, t, ds);
      if (!options.length) break;
      const m = chooseMove(b, t, ds, t === 1 ? "hard" : "medium");
      assert.ok(
        options.some((o) => o.from === m.from && o.to === m.to && o.d === m.d),
      );
      assert.ok(chooseMove(b, t, ds, "easy"));
      b = apply(b, t, m);
      ds = remaining(ds, m.d);
      for (const player of [1, -1])
        assert.equal(
          b.p.reduce((s, n) => s + Math.max(0, n * player), 0) +
            b.bar[side(player)] +
            b.off[side(player)],
          15,
        );
    }
    t = -t;
  }
  assert.ok(b.off.includes(15));
});
