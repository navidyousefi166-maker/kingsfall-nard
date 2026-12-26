export function initial() {
  const p = Array(24).fill(0);
  for (const [i, n] of [
    [23, 2],
    [12, 5],
    [7, 3],
    [5, 5],
  ]) {
    p[i] = n;
    p[23 - i] = -n;
  }
  return { p, bar: [0, 0], off: [0, 0] };
}
export const side = (t) => (t === 1 ? 0 : 1);
export function moves(b, t, d) {
  if (!Number.isInteger(d) || d < 1 || d > 6 || Math.abs(t) !== 1) return [];
  const idx = side(t),
    barred = b.bar[idx] > 0;
  const froms = barred
    ? [24]
    : Array.from({ length: 24 }, (_, i) => i).filter((i) => b.p[i] * t > 0);
  const distance = (i) => (t === 1 ? i + 1 : 24 - i);
  const farthest = barred ? 25 : Math.max(0, ...froms.map(distance));
  const result = [];
  for (const from of froms) {
    const dest = from === 24 ? (t === 1 ? 24 - d : d - 1) : from - t * d;
    if (dest >= 0 && dest < 24) {
      if (b.p[dest] * t >= -1) result.push({ from, to: dest, d });
    } else if (
      farthest <= 6 &&
      (distance(from) === d || distance(from) === farthest)
    ) {
      result.push({ from, to: 25, d });
    }
  }
  return result;
}
export function apply(b, t, m) {
  const s = { p: [...b.p], bar: [...b.bar], off: [...b.off] };
  if (m.from === 24) s.bar[side(t)]--;
  else s.p[m.from] -= t;
  if (m.to === 25) s.off[side(t)]++;
  else {
    if (s.p[m.to] === -t) {
      s.bar[side(-t)]++;
      s.p[m.to] = 0;
    }
    s.p[m.to] += t;
  }
  return s;
}
export function remaining(ds, d) {
  const a = [...ds];
  a.splice(a.indexOf(d), 1);
  return a;
}
export function legal(b, t, ds) {
  const memo = new Map();
  function depth(pos, dice) {
    if (!dice.length) return 0;
    const key = [pos.p.join(), pos.bar.join(), dice.join()].join("/");
    if (memo.has(key)) return memo.get(key);
    let n = 0;
    for (const d of new Set(dice)) {
      for (const m of moves(pos, t, d)) {
        n = Math.max(n, 1 + depth(apply(pos, t, m), remaining(dice, d)));
        if (n === dice.length) break;
      }
      if (n === dice.length) break;
    }
    memo.set(key, n);
    return n;
  }
  const count = depth(b, ds);
  const out = [];
  for (const d of new Set(ds))
    for (const m of moves(b, t, d)) {
      if (1 + depth(apply(b, t, m), remaining(ds, d)) === count) out.push(m);
    }
  const high = Math.max(...out.map((m) => m.d));
  return count === 1 ? out.filter((m) => m.d === high) : out;
}

export function diceFor(a, b) {
  return a === b ? [a, a, a, a] : [a, b];
}

export function winType(board, winner) {
  if (!winner || board.off[side(winner)] !== 15) return 0;
  if (board.off[side(-winner)] > 0) return 1;
  const home = winner === 1 ? board.p.slice(0, 6) : board.p.slice(18);
  return board.bar[side(-winner)] || home.some((n) => n * winner < 0) ? 3 : 2;
}

export function pips(board, t) {
  return board.p.reduce(
    (sum, n, i) => sum + Math.max(0, n * t) * (t === 1 ? i + 1 : 24 - i),
    25 * board.bar[side(t)],
  );
}

function evaluate(board, t, strategic) {
  if (board.off[side(t)] === 15) return winType(board, t) * 10000;
  let value =
    pips(board, -t) -
    pips(board, t) +
    board.off[side(t)] * 5 +
    board.bar[side(-t)] * 9;
  let wall = 0;
  for (let i = 0; i < 24; i++) {
    const n = board.p[i] * t;
    if (n >= 2) {
      wall++;
      value += strategic
        ? wall * 1.6 + (t === 1 ? i < 6 : i >= 18) * 3 - Math.max(n - 3, 0) * 2
        : 2;
    } else {
      wall = 0;
      if (n !== 1) continue;
      if (!strategic) {
        value -= 1;
        continue;
      }
      // Approximate the opponent's direct shots, including entry from the bar.
      let threats = 0;
      for (let d = 1; d <= 6; d++) {
        const j = i - t * d;
        if (
          board.bar[side(-t)] ? j === (t === 1 ? -1 : 24) : board.p[j] * t < 0
        )
          threats++;
      }
      value -= (1 - (1 - threats / 6) ** 2) * (t === 1 ? 24 - i : i + 1);
    }
  }
  return value;
}

// Hard evaluates distinct reachable end-of-turn positions instead of choosing
// greedily. Bound the number of expanded positions for slower mobile CPUs.
export function chooseMove(b, t, ds, level) {
  const available = legal(b, t, ds);
  if (available.length < 2) return available[0];
  if (level === "easy")
    return available[Math.floor(Math.random() * available.length)];
  const seen = new Set();
  let best = -Infinity,
    choice = available[0];
  function visit(pos, left, first) {
    const key =
      pos.p.join() +
      "/" +
      left.join() +
      "/" +
      pos.bar.join() +
      "/" +
      pos.off.join();
    if (seen.has(key)) return;
    seen.add(key);
    if (level === "hard" && left.length && seen.size < 800) {
      const next = legal(pos, t, left);
      if (next.length) {
        for (const m of next)
          visit(apply(pos, t, m), remaining(left, m.d), first);
        return;
      }
    }
    const score = evaluate(pos, t, level === "hard");
    if (score > best) {
      best = score;
      choice = first;
    }
  }
  for (const m of available) visit(apply(b, t, m), remaining(ds, m.d), m);
  return choice;
}
