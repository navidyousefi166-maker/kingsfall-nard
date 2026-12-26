import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dieWidth,
  landingX,
  faceNormals,
  faceUp,
  dots,
} from "../src/BoardDice.ts";

test("all six results settle flat with only the requested pip count facing up", () => {
  for (let d = 1; d <= 6; d++) {
    const orientation = faceUp(d);
    const heights = faceNormals.map(
      (normal) => normal.clone().applyQuaternion(orientation).z,
    );
    assert.ok(Math.abs(heights[d - 1] - 1) < 1e-10);
    assert.ok(Math.abs(heights[6 - d] + 1) < 1e-10);
    assert.equal(heights.filter((n) => Math.abs(n) < 1e-10).length, 4);
    assert.equal(new Set(dots[d - 1]).size, d);
    assert.equal(dots[d - 1].length, d);
  }
});
test("right-leaf landing positions clear the bar, points and each other", () => {
  assert.ok(landingX(0) - dieWidth / 2 > 0.5);
  assert.ok(landingX(1) + dieWidth / 2 < 6.5);
  assert.ok(landingX(1) - landingX(0) > dieWidth);
  const minFieldHeight = 7.6;
  assert.ok(minFieldHeight * (0.437 - 4 * 0.079) > 0.46 + dieWidth / 2);
  assert.ok(minFieldHeight * (0.5 - 361 / 900) > dieWidth / 2);
});
