import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { billing, products } from "../src/billing.js";
import { enterAccount, personalHistory } from "../network.js";

const key = "kingsfall-nard-account";
const token = "test." + btoa(JSON.stringify({ sub: "local-test" })) + ".fake";
const session = {
  access_token: token,
  email: "player@example.test",
  expires_at: Math.floor(Date.now() / 1000) + 600,
};
let calls, updates;
beforeEach(() => {
  calls = [];
  updates = 0;
  globalThis.window = new EventTarget();
  window.addEventListener("nard-wallet-refresh", () => updates++);
  window.NardBazaar = { postMessage: (s) => calls.push(JSON.parse(s)) };
  const db = new Map([[key, JSON.stringify(session)]]);
  globalThis.localStorage = {
    getItem: (k) => db.get(k),
    setItem: (k, v) => db.set(k, v),
    removeItem: (k) => db.delete(k),
  };
  globalThis.fetch = async () => {
    throw Error("Network forbidden");
  };
});
test("offer prices and product IDs match the existing Bazaar catalogue", () => {
  const config = JSON.parse(
    readFileSync(new URL("../bazaar-billing-config.json", import.meta.url)),
  );
  assert.deepEqual(
    products,
    config.products.map(({ sku, tokens, priceRial }) => ({
      sku,
      tokens,
      toman: priceRial / 10,
    })),
  );
});
test("browser, unknown products and guest sessions cannot start a purchase", async () => {
  assert.equal(await billing("buy", "invalid"), "invalid");
  localStorage.removeItem(key);
  assert.equal(await billing("buy", "Token20"), "invalid");
  assert.equal(calls.length, 0);
  delete window.NardBazaar;
  assert.equal(await billing("buy", "Token20"), "disabled");
  await assert.rejects(personalHistory("purchases"));
});
test("one checkout at a time; ignore unrelated replies, refresh once without changing credit locally", async () => {
  const operation = billing("buy", "tokens_50");
  assert.equal(await billing("buy", "tokens_50"), "busy");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 1);
  const { id, ...payload } = calls[0];
  assert.deepEqual(payload, { action: "buy", sku: "tokens_50", jwt: token });
  const reply = window.NardBazaar.onmessage;
  reply({ data: "invalid" });
  reply({ data: JSON.stringify({ id: "stale", code: "credited" }) });
  assert.equal(updates, 0);
  reply({ data: JSON.stringify({ id, code: "credited" }) });
  reply({ data: JSON.stringify({ id, code: "credited" }) });
  assert.equal(await operation, "credited");
  assert.equal(updates, 1);
  assert.equal(localStorage.getItem(key), JSON.stringify(session));
});
test("account changes during recovery cannot broadcast the previous purchase", async () => {
  const pending = billing("recover");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls[0].action, "recover");
  localStorage.removeItem(key);
  window.NardBazaar.onmessage({
    data: JSON.stringify({ id: calls[0].id, code: "recovered" }),
  });
  assert.equal(await pending, "invalid");
  assert.equal(updates, 0);
});
test("incorrect login never silently signs up a new user", async () => {
  const endpoints = [];
  globalThis.fetch = async (url) => {
    endpoints.push(new URL(url).pathname);
    return Response.json(
      { error_code: "invalid_credentials" },
      { status: 400 },
    );
  };
  await assert.rejects(enterAccount("player@example.test", "wrong-password"));
  assert.deepEqual(endpoints, ["/auth/v1/token"]);
});
