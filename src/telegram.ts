import type { Command } from "./useMatch";
import type { Match, Move } from "./match";

const params = new URLSearchParams(location.search);
export const groupMode = params.get("telegram") === "group";
const raw = groupMode
  ? new URLSearchParams(location.hash.slice(1)).get("tgWebAppData")
  : null;
type TelegramWindow = Window & {
  Telegram?: { WebApp?: { ready(): void; expand(): void; close(): void } };
};
const app = () => (window as TelegramWindow).Telegram?.WebApp;
if (groupMode) {
  const script = document.createElement("script");
  script.src = "https://telegram.org/js/telegram-web-app.js";
  script.onload = () => {
    app()?.ready();
    app()?.expand();
  };
  document.head.appendChild(script);
}
export function closeGroup() {
  if (app()) app()?.close();
  else location.replace(location.pathname);
}
type Snapshot = {
  waiting?: boolean;
  seeking?: boolean;
  left: number;
  other: string;
  cancelled?: string;
  side: number;
  t: number;
  rev: number;
  time: number[];
  names: string[];
  dice: number[];
  result?: string;
  nard: {
    id: string;
    b: Match["b"];
    rolled: number[];
    rollId: number;
    reason?: string;
  };
};
export function connectGroup(
  setGame: (m: Match) => void,
  profiles: (p: {
    self_username: string;
    opponent_username: string;
    clocks: number[];
  }) => void,
  warn: (s: string) => void,
  lock: (v: boolean) => void,
  send: { current: (cmd: Command, step?: Move) => void },
) {
  let stopped = false,
    ended = false,
    active = false,
    timer = 0,
    current: Snapshot | undefined;
  let queued: { cmd: string; step?: Move; rev?: number } | undefined;
  const controller = new AbortController();
  function schedule(ms: number) {
    clearTimeout(timer);
    if (!stopped && !ended && !document.hidden)
      timer = window.setTimeout(() => void request("status"), ms);
  }
  async function request(cmd: string, move?: Move) {
    if (stopped) return;
    if (cmd === "cancel" || cmd === "decline" || cmd === "offer") {
      closeGroup();
      return;
    }
    if (ended) return;
    const isAct = cmd !== "status";
    if (active) {
      if (isAct && !queued) {
        queued = { cmd, step: move, rev: current?.rev };
        lock(true);
      }
      return;
    }
    clearTimeout(timer);
    active = true;
    if (isAct) lock(true);
    try {
      if (!raw) {
        ended = true;
        warn("از لینک دعوت تلگرام وارد شوید.");
        return;
      }
      const side = current?.side;
      const from =
        move &&
        (move.from === 24 ? 0 : side === 0 ? 24 - move.from : move.from + 1);
      const action =
        cmd === "leave"
          ? "resign"
          : cmd === "roll"
            ? "roll"
            : move && from !== undefined
              ? from + "-" + (from + move.d)
              : undefined;
      const r = await fetch(
        "https://kingsfall-telegram-bot.vercel.app/api/play",
        {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(9000),
          ]),
          body: JSON.stringify({
            raw,
            room: Number(params.get("r")),
            id: params.get("id"),
            rev: current?.rev,
            action,
          }),
        },
      );
      if (stopped) return;
      if (r.status === 403) {
        ended = true;
        warn("لینک معتبر نیست. از کارت دعوت وارد شوید.");
        return;
      }
      if (!r.ok) throw Error();
      const v: Snapshot = await r.json();
      if (stopped) return;
      if (v.cancelled) {
        ended = true;
        warn(v.cancelled);
        return;
      }
      if (v.waiting) {
        warn(
          (v.seeking ? "منتظر حریف گروه" : "منتظر ورود " + v.other) +
            " • " +
            Math.min(v.seeking ? 120 : 30, Math.ceil(v.left / 1000)) +
            " ثانیه",
        );
        return;
      }
      if (!v.nard) throw Error();
      warn("");
      if (current?.rev === v.rev && !v.result) return;
      const seat = v.side === 0 ? 1 : -1,
        t = v.t === 0 ? 1 : -1;
      ended = !!v.result;
      profiles({
        self_username: v.names[v.side],
        opponent_username: v.names[1 - v.side],
        clocks: v.time,
      });
      setGame({
        id: v.nard.id,
        b: v.nard.b,
        seat,
        t,
        version: v.rev,
        ds: v.dice,
        rolled: v.nard.rolled,
        rollId: v.nard.rollId,
        deadline: Date.now() + v.time[v.t],
        phase: ended
          ? v.nard.reason === "resign"
            ? "left"
            : "done"
          : v.dice.length
            ? "move"
            : "roll",
        winner: ended ? (v.result === "بردی" ? seat : -seat) : null,
        end_reason: v.nard.reason,
      });
      current = v;
    } catch {
      if (!stopped) warn("در حال اتصال مجدد…");
    } finally {
      active = false;
      if (!stopped) {
        lock(false);
        const next = queued;
        queued = undefined;
        if (next && next.rev === current?.rev)
          void request(next.cmd, next.step);
        else schedule(current?.side === current?.t ? 1800 : 1100);
      }
    }
  }
  send.current = (cmd, step) => void request(cmd, step);
  const refresh = () => schedule(0);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("online", refresh);
  schedule(0);
  return () => {
    stopped = true;
    controller.abort();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("online", refresh);
  };
}
