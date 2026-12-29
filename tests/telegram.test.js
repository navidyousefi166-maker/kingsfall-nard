import test from "node:test";
import assert from "node:assert/strict";
import { initial, legal, apply, remaining } from "../rules.js";

// No Telegram account, live game, or real timers are used.
globalThis.location = { search: "?telegram=group&r=7&id=test", hash: "#tgWebAppData=fixture" };
globalThis.document = Object.assign(new EventTarget(), {
  createElement: () => ({}),
  head: { appendChild() {} },
});
const { connectGroup } = await import("../src/telegram.ts");

function snapshot(side = 0, dice = [2, 1]) {
  return {
    side, t: side, dice, rev: 8, time: [300000, 300000], names: ["A", "B"],
    nard: { id: "fixture", b: initial(), rolled: dice.slice(0, 2), rollId: 3 },
  };
}

async function setup(t, start) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.window = Object.assign(new EventTarget(), { setTimeout });
  const calls = [];
  t.mock.method(globalThis, "fetch", (_, { body, signal }) =>
    new Promise((resolve) => {
      calls.push({
        ...JSON.parse(body), signal,
        async reply(value, status = 200) {
          resolve(Response.json(value, { status }));
          await new Promise((done) => setImmediate(done));
        },
      });
    }),
  );
  const send = {};
  const view = { calls, frames: [] };
  const stop = connectGroup(
    (m) => { view.game = m; view.frames.push(m); },
    () => {},
    (s) => { view.warning = s; },
    (b) => { view.busy = b; },
    send,
  );
  t.after(stop);
  t.mock.timers.tick(0);
  await calls[0].reply(start);
  view.send = send.current;
  view.tap = () => {
    const m = view.game;
    const step = legal(m.b, m.t, m.ds)[0];
    assert.ok(step);
    send.current("move", step);
    return step;
  };
  return view;
}

test("a tap preempts polling; stale reads cannot undo either of two fast taps", async (t) => {
  const start = snapshot();
  const v = await setup(t, start);
  t.mock.timers.tick(1800);
  const poll = v.calls[1];
  const move = v.tap();
  assert.ok(poll.signal.aborted);
  assert.equal(v.calls[2].action, (24 - move.from) + "-" + (24 - move.from + move.d));
  assert.equal(v.calls[2].rev, 8);
  assert.deepEqual(v.game.b, apply(start.nard.b, 1, move));
  assert.equal(v.busy, false);
  const first = v.game;
  v.tap();
  const second = v.game;
  assert.equal(v.busy, true);
  assert.equal(v.calls.length, 3);
  assert.deepEqual(second.ds, []);
  assert.equal(second.t, 1);
  await poll.reply(start);
  assert.equal(v.game, second);
  await v.calls[2].reply({
    ...start, rev: 9, dice: remaining(start.dice, move.d),
    nard: { ...start.nard, b: first.b },
  });
  assert.equal(v.game, second);
  assert.equal(v.calls[3].rev, 9);
  await v.calls[3].reply({
    ...start, rev: 10, t: 1, dice: [], nard: { ...start.nard, b: second.b },
  });
  assert.equal(v.game.t, -1);
  assert.equal(v.busy, false);
  assert.equal(v.game.version, 10);
  assert.deepEqual(v.frames.map((m) => m.b), [start.nard.b, first.b, second.b, second.b]);
});

test("four black doubles preview immediately and use only confirmed revisions", async (t) => {
  const start = snapshot(1, [1, 1, 1, 1]);
  const v = await setup(t, start);
  const steps = [];
  for (let i = 0; i < 4; i++) steps.push(v.tap());
  assert.equal(v.calls.length, 2);
  assert.equal(v.game.version, 8);
  assert.equal(v.game.phase, "move");
  const final = v.game.b;
  for (const [i, step] of steps.entries()) {
    const call = v.calls[i + 1], shown = v.frames[i + 1];
    assert.equal(call.rev, 8 + i);
    assert.equal(call.action, (step.from + 1) + "-" + (step.from + 2));
    await call.reply({
      ...start, rev: 9 + i, dice: shown.ds, t: i === 3 ? 0 : 1,
      nard: { ...start.nard, b: shown.b },
    });
    assert.deepEqual(v.game.b, final);
  }
  assert.equal(v.game.t, 1);
});

test("unchanged or corrected server state discards unconfirmed continuations", async (t) => {
  const start = snapshot();
  const v = await setup(t, start);
  v.send("move", { from: 0, to: 5, d: 5 });
  assert.equal(v.calls.length, 1);
  v.tap();
  v.tap();
  await v.calls[1].reply(start);
  assert.equal(v.calls.length, 2);
  assert.deepEqual(v.game.b, start.nard.b);
  assert.equal(v.busy, false);
  v.tap();
  v.tap();
  await v.calls[2].reply({ ...start, rev: 9, dice: [1] });
  assert.equal(v.calls.length, 3);
  assert.deepEqual(v.game.b, start.nard.b);
});

test("an ambiguous failure resyncs without resending the move", async (t) => {
  const start = snapshot();
  const v = await setup(t, start);
  v.tap();
  const first = v.game;
  v.tap();
  await v.calls[1].reply({}, 503);
  assert.deepEqual(v.game.b, start.nard.b);
  assert.ok(v.warning);
  t.mock.timers.tick(0);
  assert.equal(v.calls[2].action, undefined);
  await v.calls[2].reply({
    ...start, rev: 9, dice: first.ds, nard: { ...start.nard, b: first.b },
  });
  assert.deepEqual(v.game.b, first.b);
  assert.equal(v.warning, "");
  assert.equal(v.busy, false);
  assert.equal(v.calls.length, 3);
});

test("bearing off previews the stone but never declares a local win", async (t) => {
  const start = snapshot(0, [1]);
  const p = Array(24).fill(0);
  p[0] = 1;
  p[23] = -15;
  start.nard.b = { p, bar: [0, 0], off: [14, 0] };
  const v = await setup(t, start);
  v.tap();
  assert.equal(v.game.b.off[0], 15);
  assert.equal(v.game.winner, null);
  assert.equal(v.game.phase, "move");
  assert.equal(v.calls[1].action, "24-25");
  await v.calls[1].reply({
    ...start, rev: 9, dice: [], result: "بردی", nard: { ...start.nard, b: v.game.b },
  });
  assert.equal(v.game.winner, 1);
  assert.equal(v.game.phase, "done");
});
