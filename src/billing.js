import { accountEmail, registeredBillingSession } from "../network.js";

// The native bridge is injected by AndroidX only into the app's local origin.
// Never infer credits from a reply. Refresh the server wallet on settlement.
export const products = [
  { sku: "Token20", tokens: 20, toman: 50000 },
  { sku: "tokens_50", tokens: 50, toman: 100000 },
];
export const hasMarket = () =>
  typeof window.NardBazaar?.postMessage === "function";
let busy = false;

export async function billing(action, sku = "") {
  if (busy) return "busy";
  if (!hasMarket()) return "disabled";
  const email = accountEmail();
  if (
    !email ||
    !(
      (action === "recover" && !sku) ||
      (action === "buy" && products.some((p) => p.sku === sku))
    )
  )
    return "invalid";
  busy = true;
  try {
    const jwt = await registeredBillingSession();
    if (email !== accountEmail()) return "invalid";
    const id = crypto.randomUUID();
    const bridge = window.NardBazaar;
    const code = await new Promise((resolve) => {
      const finish = (result) => {
        clearTimeout(timer);
        bridge.onmessage = null;
        resolve(result);
      };
      const timer = setTimeout(() => finish("pending"), 245000);
      bridge.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.id === id && typeof message.code === "string")
            finish(message.code);
        } catch {
          /* malformed replies cannot confirm payment */
        }
      };
      try {
        bridge.postMessage(JSON.stringify({ id, action, sku, jwt }));
      } catch {
        finish("unavailable");
      }
    });
    if (email !== accountEmail()) return "invalid";
    if (["credited", "pending", "recovered"].includes(code)) {
      window.dispatchEvent(new Event("nard-wallet-refresh"));
    }
    return code;
  } catch {
    return "unavailable";
  } finally {
    busy = false;
  }
}

export function watchRecovery() {
  const recover = () => {
    if (hasMarket() && accountEmail() && !document.hidden)
      void billing("recover");
  };
  const events = ["online", "pageshow", "nard-bazaar-resume"];
  events.forEach((event) => window.addEventListener(event, recover));
  document.addEventListener("visibilitychange", recover);
  recover();
  return () => {
    events.forEach((event) => window.removeEventListener(event, recover));
    document.removeEventListener("visibilitychange", recover);
  };
}
