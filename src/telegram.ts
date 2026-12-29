import { apply, legal, remaining } from "../rules.js";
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
  turnMs?: number;
  turn_deadline?: string;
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

type Action = "status" | "roll" | "move" | "leave";
type Pending = { step: Move; preview: Match };

function toMatch(v: Snapshot, previous?: Match): Match {
  const seat = v.side === 0 ? 1 : -1;
  const deadline = Date.now() + v.time[v.t];
  // Repeated snapshots of one turn must never add network delay to the clock.
  const sameTurn =
    previous && v.turn_deadline && v.turn_deadline === previous.turn_deadline;
  return {
    id: v.nard.id,
    b: v.nard.b,
    seat,
    t: v.t === 0 ? 1 : -1,
    version: v.rev,
    ds: v.dice,
    rolled: v.nard.rolled,
    rollId: v.nard.rollId,
    turnMs: v.turnMs,
    turn_deadline: v.turn_deadline,
    deadline: sameTurn ? Math.min(previous.deadline, deadline) : deadline,
    phase: v.result
      ? v.nard.reason === "resign"
        ? "left"
        : "done"
      : v.dice.length
        ? "move"
        : "roll",
    winner: v.result ? (v.result === "بردی" ? seat : -seat) : null,
    end_reason: v.nard.reason,
  };
}

// A move can preview stones and spent dice, never a roll, turn change or win.
function previewMove(m: Match, step: Move): Match | undefined {
  if (
    m.phase !== "move" ||
    m.t !== m.seat ||
    Date.now() >= m.deadline ||
    !legal(m.b, m.t, m.ds).some(
      (x) => x.from === step.from && x.to === step.to && x.d === step.d,
    )
  )
    return;
  return {
    ...m,
    b: apply(m.b, m.t, step),
    ds: remaining(m.ds, step.d),
  };
}

function matchesPreview(actual: Match, preview: Match) {
  return (
    actual.id === preview.id &&
    actual.seat === preview.seat &&
    actual.t === preview.t &&
    actual.phase === "move" &&
    actual.rollId === preview.rollId &&
    actual.b.p.join() === preview.b.p.join() &&
    actual.b.bar.join() === preview.b.bar.join() &&
    actual.b.off.join() === preview.b.off.join() &&
    [...actual.ds].sort().join() === [...preview.ds].sort().join()
  );
}

function moveAction(step: Move, seat: number) {
  const from = step.from === 24 ? 0 : seat === 1 ? 24 - step.from : step.from + 1;
  return from + "-" + (from + step.d);
}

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
    recovering = false,
    resignQueued = false,
    timer = 0;
  let confirmed: Match | undefined;
  let active: { cmd: Action; controller: AbortController } | undefined;
  // At most the dice already rolled for this turn. Only the head is sent.
  const pending: Pending[] = [];

  function schedule(ms: number) {
    clearTimeout(timer);
    if (!active && !stopped && !ended && !document.hidden)
      timer = window.setTimeout(() => void request("status"), ms);
  }
  function rollback() {
    if (pending.length && confirmed) setGame(confirmed);
    pending.length = 0;
    resignQueued = false;
  }
  function accept(v: Snapshot, cmd: Action) {
    if (v.cancelled) {
      rollback();
      ended = true;
      warn(v.cancelled);
      return;
    }
    if (v.waiting && !confirmed) {
      warn(
        (v.seeking ? "منتظر حریف گروه" : "منتظر ورود " + v.other) +
          " • " +
          Math.min(v.seeking ? 120 : 30, Math.ceil(v.left / 1000)) +
          " ثانیه",
      );
      return;
    }
    if (!v.nard || !Number.isInteger(v.rev)) throw Error("Missing match");
    const previous = confirmed;
    if (previous && (previous.id !== v.nard.id || v.rev < previous.version))
      throw Error("Stale match");
    warn("");
    if (
      cmd === "status" &&
      previous?.version === v.rev &&
      !v.result &&
      !recovering
    )
      return;

    const next = toMatch(v, previous);
    ended = !!v.result;
    profiles({
      self_username: v.names[v.side],
      opponent_username: v.names[1 - v.side],
      clocks: v.time,
    });
    const head = pending.shift();
    confirmed = next;
    // An identical revision can mean a rejected move. Never replay a tap
    // against a corrected position, another turn, or an uncertain response.
    if (
      head &&
      previous &&
      next.version === previous.version + 1 &&
      matchesPreview(next, head.preview)
    ) {
      if (pending.length && !resignQueued) return; // a later tap is already on screen
      next.b = head.preview.b;
    } else {
      pending.length = 0;
    }
    setGame(next);
  }

  async function request(cmd: Action) {
    if (stopped || ended) return;
    if (active) {
      if (cmd === "status" || active.cmd !== "status") return;
      // Input takes priority over polling. A late poll cannot paint over it.
      active.controller.abort();
    }
    clearTimeout(timer);
    const flight = { cmd, controller: new AbortController() };
    active = flight;
    const timeout = window.setTimeout(() => flight.controller.abort(), 9000);
    if (cmd === "roll" || cmd === "leave") lock(true);
    try {
      if (!raw) {
        ended = true;
        warn("از لینک دعوت تلگرام وارد شوید.");
        return;
      }
      const action =
        cmd === "leave"
          ? "resign"
          : cmd === "roll"
            ? "roll"
            : cmd === "move" && confirmed
              ? moveAction(pending[0].step, confirmed.seat)
              : undefined;
      const r = await fetch(
        "https://kingsfall-telegram-bot.vercel.app/api/play",
        {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          signal: flight.controller.signal,
          body: JSON.stringify({
            raw,
            room: Number(params.get("r")),
            id: params.get("id"),
            rev: confirmed?.version,
            action,
          }),
        },
      );
      if (stopped || active !== flight) return;
      if (r.status === 403) {
        rollback();
        ended = true;
        warn("لینک معتبر نیست. از کارت دعوت وارد شوید.");
        return;
      }
      if (!r.ok) throw Error("Group request failed");
      const v: Snapshot = await r.json();
      if (stopped || active !== flight) return;
      accept(v, cmd);
      recovering = false;
    } catch {
      if (stopped || active !== flight) return;
      rollback();
      recovering = true;
      warn("در حال اتصال مجدد…");
    } finally {
      clearTimeout(timeout);
      if (!stopped && active === flight) {
        active = undefined;
        if (!ended && resignQueued) {
          resignQueued = false;
          pending.length = 0;
          void request("leave");
        } else if (!ended && pending.length) {
          void request("move");
        } else {
          lock(false);
          const pollDelay = confirmed?.seat === confirmed?.t ? 1800 : 1100;
          schedule(recovering && cmd !== "status" ? 0 : pollDelay);
        }
      }
    }
  }

  send.current = (cmd, step) => {
    if (stopped) return;
    if (cmd === "cancel" || cmd === "decline" || cmd === "offer") {
      closeGroup();
      return;
    }
    if (ended || resignQueued) return;
    if (cmd === "leave" && active && active.cmd !== "status") {
      if (active.cmd !== "leave") {
        resignQueued = true;
        lock(true);
      }
      return;
    }
    if (cmd === "move") {
      if (
        recovering ||
        !step ||
        !confirmed ||
        (active && active.cmd !== "move" && active.cmd !== "status")
      )
        return;
      const view = pending[pending.length - 1]?.preview ?? confirmed;
      const preview = previewMove(view, step);
      if (!preview) return;
      pending.push({ step, preview });
      setGame(preview);
      if (!preview.ds.length) lock(true);
      if (active?.cmd === "move") return;
    }
    void request(cmd);
  };
  const refresh = () => schedule(0);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("online", refresh);
  schedule(0);
  return () => {
    stopped = true;
    active?.controller.abort();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("online", refresh);
  };
}
