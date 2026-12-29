import test from "node:test";
import assert from "node:assert/strict";
import { watchTurnClock } from "../src/turnClock.ts";

function setup(t, duration) {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 10000 });
  globalThis.window = { setTimeout, clearTimeout };
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  const deadline = Date.now() + duration;
  const ticks = [];
  const stop = watchTurnClock(deadline, (now) => {
    ticks.push(Math.max(0, Math.ceil((deadline - now) / 1000)));
  });
  t.after(() => {
    stop();
    delete globalThis.window;
    delete globalThis.document;
  });
  return { ticks, stop };
}

test("turn clock aligns fractional starts and stops at the deadline", (t) => {
  const { ticks } = setup(t, 30250);
  t.mock.timers.tick(249);
  assert.deepEqual(ticks, [31]);
  t.mock.timers.tick(1);
  for (let i = 0; i < 32; i++) t.mock.timers.tick(1000);
  assert.deepEqual(ticks, Array.from({ length: 32 }, (_, i) => 31 - i));
});

test("hidden tabs resume at the real remaining time and unmount cancels work", (t) => {
  const { ticks, stop } = setup(t, 30000);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(22550);
  assert.deepEqual(ticks, [30]);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(450);
  assert.deepEqual(ticks, [30, 8, 7]);
  stop();
  document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(20000);
  assert.deepEqual(ticks, [30, 8, 7]);
});
