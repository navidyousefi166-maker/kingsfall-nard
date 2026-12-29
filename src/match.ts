import {
  initial,
  legal,
  apply,
  remaining,
  diceFor,
  side,
  winType,
} from "../rules.js";

export type Mode = "online" | "easy" | "medium" | "hard";
export type Move = { from: number; to: number; d: number };
export type Match = {
  id: string;
  b: { p: number[]; bar: number[]; off: number[] };
  seat: number;
  t: number;
  ds: number[];
  rolled: number[];
  phase: "waiting" | "roll" | "move" | "done" | "left";
  winner?: number | null;
  version: number;
  opening_pending?: boolean;
  opening_rolls?: number[];
  end_reason?: string;
  tournament_waiting?: boolean;
  tournament_id?: string;
  turnMs?: number;
  turn_deadline?: string;
  server_now?: string;
  deadline: number;
  rollId: number;
};
export const isDone = (m: Match) => m.phase === "left" || m.phase === "done";
export const ownTurn = (m: Match) =>
  m.opening_pending ? !m.opening_rolls?.[side(m.seat)] : m.t === m.seat;
export const duration = 30000;
export function fresh(): Match {
  return {
    id: "cpu-" + Date.now(),
    b: initial(),
    seat: 1,
    t: 1,
    ds: [],
    rolled: [],
    phase: "roll",
    version: 0,
    opening_pending: true,
    deadline: 0,
    rollId: 0,
  };
}
export function localRoll(m: Match, a: number, b: number): Match {
  if (m.phase !== "roll") return m;
  const next = {
    ...m,
    rolled: [a, b],
    rollId: m.rollId + 1,
    version: m.version + 1,
  };
  if (m.opening_pending && a === b) return next;
  const t = m.opening_pending ? (a > b ? 1 : -1) : m.t;
  const ds = diceFor(a, b);
  const deadline = m.opening_pending ? Date.now() + duration : m.deadline;
  const play = { ...next, t, ds, opening_pending: false, deadline };
  return legal(play.b, t, ds).length ? { ...play, phase: "move" } : pass(play);
}
function pass(m: Match): Match {
  return {
    ...m,
    t: -m.t,
    ds: [],
    phase: "roll",
    deadline: Date.now() + duration,
  };
}
export function localMove(m: Match, step: Move): Match {
  if (
    m.phase !== "move" ||
    !legal(m.b, m.t, m.ds).some(
      (x) => x.from === step.from && x.to === step.to && x.d === step.d,
    )
  )
    return m;
  const b = apply(m.b, m.t, step),
    ds = remaining(m.ds, step.d);
  const next = { ...m, b, ds, version: m.version + 1 };
  if (winType(b, m.t)) return { ...next, winner: m.t, phase: "done" };
  return legal(b, m.t, ds).length ? next : pass(next);
}
export function endReason(m: Match) {
  if (m.end_reason === "opening_timeout") return "زمان تاس آغازین تمام شد";
  if (m.end_reason === "timeout") return "پایان زمان نوبت";
  if (m.phase === "left")
    return m.winner === m.seat ? "حریف تسلیم شد" : "تسلیم شدید";
  return ["پایان مسابقه", "برد عادی", "مارس", "مارس سیاه"][
    winType(m.b, m.winner)
  ];
}
export function fromServer(m: Match, last?: Match): Match {
  if (
    !m.id ||
    m.b?.p?.length !== 24 ||
    !Array.isArray(m.ds) ||
    !Array.isArray(m.rolled) ||
    !Number.isInteger(m.version) ||
    ![1, -1].includes(m.seat) ||
    !["roll", "move", "done", "left", "waiting"].includes(m.phase)
  )
    throw Error("Invalid snapshot");
  const same = m.id === last?.id;
  if (same && m.version < last.version) return last;
  const ms = Date.parse(m.turn_deadline || "") - Date.parse(m.server_now || "");
  const now = Date.now();
  let deadline = Number.isFinite(ms) ? now + Math.max(0, ms) : 0;
  if (same && last.deadline && last.turn_deadline === m.turn_deadline)
    deadline = Math.min(last.deadline, deadline);
  const rolled =
    m.opening_pending && m.opening_rolls?.some(Boolean)
      ? m.opening_rolls.filter(Boolean)
      : m.rolled.slice(0, 2);
  const reroll =
    rolled.length > 0 &&
    (!same ||
      (last.version < m.version &&
        (last.phase === "roll" ||
          last.phase === "waiting" ||
          rolled.join() !== last.rolled.join())));
  return {
    ...m,
    rolled,
    deadline,
    rollId: (last?.rollId || 0) + Number(reroll),
  };
}
