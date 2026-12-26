import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adminTournament,
  isNardAdmin,
  tournamentRequest,
  tournamentSchedule,
} from "../network.js";

test("mocked tournament RPC permits anonymous schedule only, keeps registration and format server-authoritative", async (t) => {
  let signedIn = false,
    admin = false,
    registered = false,
    format = 1;
  const calls = [];
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) =>
        key === "kingsfall-nard-account" && signedIn
          ? JSON.stringify({
              email: "tester@example.invalid",
              access_token: "sandbox",
              expires_at: Date.now() / 1000 + 3600,
            })
          : null,
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const rpc = url.split("/").pop();
    const body = JSON.parse(options.body);
    calls.push([rpc, body]);
    assert.equal(options.method, "POST");
    if (rpc === "nard_tournament_schedule")
      return Response.json({ count: 0, best_of: format });
    assert.equal(options.headers.Authorization, "Bearer sandbox");
    if (rpc === "nard_is_admin") return Response.json(admin);
    if (rpc === "nard_admin_tournament") {
      if (!admin) return new Response(null, { status: 403 });
      if (body.p_best_of != null) format = body.p_best_of;
      return Response.json(format);
    }
    assert.equal(rpc, "nard_tournament");
    if (body.action === "join") registered = true;
    if (body.action === "withdraw") registered = false;
    return Response.json({ phase: "open", registered });
  });
  assert.equal((await tournamentSchedule()).best_of, 1);
  await assert.rejects(tournamentRequest("join"));
  assert.equal(await isNardAdmin(), false);
  assert.equal(calls.length, 1);
  signedIn = true;
  assert.equal((await tournamentRequest("join")).registered, true);
  assert.equal((await tournamentRequest()).registered, true);
  assert.equal((await tournamentRequest("withdraw")).registered, false);
  assert.deepEqual(
    calls.slice(1).map(([, body]) => body.action),
    ["join", "status", "withdraw"],
  );
  await assert.rejects(adminTournament(7));
  admin = true;
  assert.equal(await isNardAdmin(), true);
  assert.equal(await adminTournament(), 1);
  assert.equal(await adminTournament(3), 3);
  assert.deepEqual(calls.at(-1), ["nard_admin_tournament", { p_best_of: 3 }]);
});
