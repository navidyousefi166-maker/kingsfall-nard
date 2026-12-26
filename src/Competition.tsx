import { useEffect, useRef, useState } from "react";
import { ChevronLeft, History, Shield, Trophy } from "lucide-react";
import { matchRoute, matchSessionKey, tournamentSchedule } from "../network.js";
import "./Competition.css";

export type EventKind = "league" | "tournament";
export type Assignment = { kind: EventKind; gameId: string };
type Schedule = { startsAt: number; count: number; bestOf: number };

export function useAssignments(
  enabled: boolean,
  enter: (assignment: Assignment) => void,
) {
  const latest = useRef(enter);
  latest.current = enter;
  const check = useRef(() => {});
  useEffect(() => {
    if (!enabled) return;
    let alive = true,
      busy = false,
      retry = 1800,
      timer: number;
    async function poll() {
      if (!alive || document.hidden || busy) return;
      window.clearTimeout(timer);
      const account = matchSessionKey();
      busy = true;
      try {
        const route = account ? await matchRoute() : null;
        if (!alive || document.hidden || account !== matchSessionKey()) return;
        if (
          route?.game_id &&
          (route.kind === "league" || route.kind === "tournament")
        ) {
          latest.current({ kind: route.kind, gameId: route.game_id });
        }
        retry = 1800;
      } catch {
        retry = Math.min(15000, retry * 2);
      } finally {
        busy = false;
        if (alive && !document.hidden) timer = window.setTimeout(poll, retry);
      }
    }
    check.current = poll;
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("online", poll);
    window.addEventListener("pageshow", poll);
    window.addEventListener("storage", poll);
    void poll();
    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("online", poll);
      window.removeEventListener("pageshow", poll);
      window.removeEventListener("storage", poll);
    };
  }, [enabled]);
  return check;
}

export function Countdown() {
  const [info, set] = useState<Schedule>();
  const [now, tick] = useState(() => performance.now());
  useEffect(() => {
    let active = true,
      loading = false,
      next = 0;
    async function run() {
      if (!active || document.hidden) return;
      const t = performance.now();
      tick(t);
      if (t < next || loading) return;
      loading = true;
      try {
        const data = await tournamentSchedule();
        const left = Date.parse(data.starts_at) - Date.parse(data.server_now);
        if (!Number.isFinite(left) || !active) return;
        set({
          startsAt: performance.now() + left,
          count: Number(data.count),
          bestOf: Number(data.best_of),
        });
        next = t + (left > 10000 ? 10000 : 3000);
      } catch {
        next = t + 15000;
        if (active) set(undefined);
      } finally {
        loading = false;
      }
    }
    function wake() {
      next = 0;
      void run();
    }
    const id = window.setInterval(run, 1000);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    void run();
    return () => {
      active = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, []);
  if (!info) return <small>زمان‌بندی و ثبت‌نام</small>;
  const seconds = Math.max(0, Math.ceil((info.startsAt - now) / 1000));
  const time = [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => n.toLocaleString("fa-IR", { minimumIntegerDigits: 2 }))
    .join(":");
  return (
    <small className="event-time">
      {seconds ? <bdi dir="ltr">{time}</bdi> : "در حال شروع"} ·{" "}
      {info.count.toLocaleString("fa-IR")} نفر
    </small>
  );
}

export function Competitions({
  go,
}: {
  go: (page: EventKind | "history") => void;
}) {
  return (
    <section className="competitions">
      <button onClick={() => go("tournament")}>
        <Trophy />
        <span>
          تورنمنت
          <Countdown />
        </span>
        <ChevronLeft />
      </button>
      <button onClick={() => go("league")}>
        <Shield />
        <span>
          لیگ شبانه<small>جدول گروه و برنامهٔ بازی‌ها</small>
        </span>
        <ChevronLeft />
      </button>
      <button onClick={() => go("history")}>
        <History />
        تاریخچهٔ مسابقات
        <ChevronLeft />
      </button>
    </section>
  );
}
