import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fresh,
  localRoll,
  localMove,
  fromServer,
  isDone,
  endReason,
  ownTurn,
} from "../src/match.ts";
import { legal } from "../rules.js";

test("opening tie, legal first play, invalid input and change of turn", () => {
  const tied = localRoll(fresh(), 3, 3);
  assert.ok(tied.opening_pending);
  const start = localRoll(tied, 2, 6);
  assert.equal(start.t, -1);
  assert.equal(ownTurn(start), false);
  assert.deepEqual(start.ds, [2, 6]);
  assert.equal(localMove(start, { from: 24, to: 21, d: 3 }), start);
  const first = localMove(start, legal(start.b, start.t, start.ds)[0]);
  const next = localMove(first, legal(first.b, first.t, first.ds)[0]);
  assert.equal(next.t, 1);
  assert.equal(next.phase, "roll");
  const doubles = localRoll(next, 1, 1);
  assert.equal(doubles.ds.length, 4);
  assert.equal(localRoll(doubles, 6, 6), doubles);
});
test("completed game cannot roll, move or change score", () => {
  const m = fresh();
  m.b.p.fill(0);
  m.b.p[0] = 1;
  m.b.p[22] = -15;
  m.b.off[0] = 14;
  const final = localMove(localRoll(m, 6, 4), { from: 0, to: 25, d: 6 });
  assert.ok(isDone(final));
  assert.equal(endReason(final), "مارس");
  assert.equal(localRoll(final, 1, 2), final);
  assert.equal(localMove(final, { from: 0, to: 25, d: 4 }), final);
});
test("authoritative revisions ignore stale updates and preserve deadline", () => {
  const server = {
    ...fresh(),
    id: "remote",
    version: 7,
    turn_deadline: "2026-03-03T11:00:30Z",
    server_now: "2026-03-03T11:00:15Z",
  };
  const current = fromServer(server);
  assert.ok(current.deadline - Date.now() <= 15000);
  assert.equal(fromServer({ ...server, version: 6 }, current), current);
  assert.equal(
    fromServer({ ...server, server_now: "2026-03-03T11:00:00Z" }, current)
      .deadline,
    current.deadline,
  );
  const next = fromServer(
    {
      ...server,
      opening_pending: false,
      phase: "move",
      version: 8,
      rolled: [3, 2],
      ds: [3, 2],
    },
    current,
  );
  assert.equal(next.rollId, current.rollId + 1);
  assert.equal(fromServer(next, next).rollId, next.rollId);
  assert.throws(() => fromServer({ ...server, seat: 0 }));
});

test("mocked RPC reconnect checks active match before joining and preserves revision on rejection", async (t) => {
  const store = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => store.get(key) || null,
      setItem: (key, v) => store.set(key, v),
      removeItem: (key) => store.delete(key),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  const requests = [];
  const state = {
    ...fresh(),
    id: "sample-match",
    version: 7,
    opening_pending: false,
  };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.includes("/auth/v1/signup")) {
      return Response.json({
        access_token:
          "test." + btoa(JSON.stringify({ sub: "test-player" })) + ".example",
        refresh_token: "mock",
        expires_in: 3600,
      });
    }
    assert.ok(url.endsWith("/rest/v1/rpc/nard_play"));
    const body = JSON.parse(options.body);
    requests.push(body);
    if (body.action === "move") return new Response(null, { status: 409 });
    return Response.json(state);
  });
  const { requestGame } = await import("../network.js");
  await requestGame("join");
  const resumed = await requestGame("join");
  assert.equal(resumed.resumed, true);
  assert.deepEqual(requests, [
    { action: "join" },
    { action: "status", game_id: state.id },
  ]);
  await assert.rejects(
    requestGame("move", {
      game_id: state.id,
      revision: 6,
      source_point: 0,
      target_point: 3,
      die: 3,
    }),
  );
  const sync = await requestGame("status", { game_id: state.id });
  assert.equal(sync.version, 7);
  assert.deepEqual(
    requests.map((x) => x.action),
    ["join", "status", "move", "status"],
  );
});
