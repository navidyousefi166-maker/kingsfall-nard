import { useEffect, useRef, useState } from "react";
import { ChartNoAxesColumn, ChevronLeft, Clock3, RotateCw } from "lucide-react";
import {
  accountEmail,
  leagueRequest,
  listenLeagueRevisions,
} from "../network.js";
import "./League.css";

type Props = { login: () => void; play: () => void; ranking: () => void };
type Row = {
  name: string;
  seat: number;
  me: boolean;
  level: number;
  points: number;
  diff: number;
  place: number;
};
type Game = { night: number; at: string; score: [number, number] };
type Personal = Game & {
  opponent: string;
  done: boolean;
  result: "win" | "loss" | "none";
  game?: string;
};
type Fixture = Game & {
  player1: string;
  player2: string;
  mine: boolean;
  winner: 1 | 2 | null;
  state: "scheduled" | "pending" | "playing" | "done";
};
type Snapshot = {
  state: "new" | "waiting" | "running" | "finished";
  level: number;
  rows?: Row[];
  fixtures?: Personal[];
  group_fixtures?: Fixture[];
};

const fa = (n: number) => n.toLocaleString("fa-IR");
const date = new Intl.DateTimeFormat("fa-IR", {
  timeZone: "Asia/Tehran",
  weekday: "long",
  month: "long",
  day: "numeric",
});
const time = new Intl.DateTimeFormat("fa-IR", {
  timeZone: "Asia/Tehran",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function DateTime({ at }: { at: string }) {
  const value = new Date(at);
  return (
    <time dateTime={at}>
      {date.format(value)} · {time.format(value)}
    </time>
  );
}

// A new component per account prevents stale private league snapshots from crossing sessions.
export default function League(props: Props) {
  const [email, setEmail] = useState<string | null>(() => accountEmail());
  useEffect(() => {
    const sync = () => setEmail(accountEmail());
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return <LeaguePanel key={email || "guest"} email={email} {...props} />;
}

function useLeague(email: string | null) {
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);
  const refresh = useRef<(action?: "join" | "status") => void>(() => {});
  useEffect(() => {
    if (!email) return;
    let disposed = false,
      paused = document.hidden,
      busy = false,
      dirty = false,
      pendingJoin = false,
      delay = 1000;
    let timer: number | undefined;
    const active = () => !disposed && !paused && accountEmail() === email;
    // Only retry reads. A timed-out join could already have succeeded on the server.
    async function load(action: "status" | "join" = "status") {
      if (!active()) return;
      if (busy) {
        if (action === "status") dirty = true;
        else {
          pendingJoin = true;
          setJoining(true);
        }
        return;
      }
      busy = true;
      dirty = false;
      window.clearTimeout(timer);
      if (action === "join") setJoining(true);
      try {
        const snapshot: Snapshot = await leagueRequest(action);
        if (!active()) return;
        if (
          !snapshot ||
          !["new", "waiting", "running", "finished"].includes(snapshot.state)
        )
          throw Error();
        setData(snapshot);
        setError("");
        delay = 1000;
        // Reconcile missed notifications while waiting for the group or the next round.
        if (snapshot.state === "running" || snapshot.state === "waiting") {
          const until = (snapshot.fixtures || []).find((f) => !f.done);
          const ms = until ? Date.parse(until.at) - Date.now() : 60000;
          timer = window.setTimeout(
            () => void load(),
            Math.max(8000, Math.min(ms + 1000, 60000)),
          );
        }
      } catch {
        if (!active()) return;
        setError(
          action === "join"
            ? "ثبت‌نام هنوز تأیید نشده است. وضعیت دوباره بررسی می‌شود."
            : "ارتباط با لیگ قطع شد. در حال تلاش دوباره…",
        );
        timer = window.setTimeout(() => void load(), delay);
        delay = Math.min(delay * 2, 30000);
      } finally {
        busy = false;
        if (!disposed && action === "join") setJoining(false);
        if (pendingJoin && active()) {
          pendingJoin = false;
          if (action === "status") void load("join");
        } else if (dirty && active()) void load();
      }
    }
    refresh.current = load;
    const stream = listenLeagueRevisions(
      () => void load(),
      (connected: boolean) => {
        if (connected) void load();
      },
    );
    function sleep() {
      if (pendingJoin) {
        pendingJoin = false;
        setJoining(false);
      }
      paused = true;
      stream.pause();
      window.clearTimeout(timer);
    }
    function wake() {
      if (document.hidden) {
        sleep();
        return;
      }
      paused = false;
      stream.resume();
      void load();
    }
    window.addEventListener("pagehide", sleep);
    window.addEventListener("pageshow", wake);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    wake();
    return () => {
      disposed = true;
      stream.close();
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", sleep);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [email]);
  return { data, error, joining, refresh };
}

function LeaguePanel({
  email,
  login,
  play,
  ranking,
}: Props & { email: string | null }) {
  const { data, error, joining, refresh } = useLeague(email);
  const rows = data?.rows || [],
    games = data?.fixtures || [],
    fixtures = data?.group_fixtures || [];
  const active = games.some((f) => f.game && !f.done);
  const nextNight = fixtures.find((f) => f.state !== "done")?.night;
  const state = data?.state;
  const description = !email
    ? "برای ثبت‌نام وارد حساب خود شوید."
    : joining
      ? "در حال ثبت‌نام…"
      : !state
        ? "در حال دریافت اطلاعات لیگ…"
        : {
            new: "پس از ثبت‌نام در یک گروه هم‌سطح قرار می‌گیرید.",
            waiting: fa(rows.length) + " از ۸ نفر ثبت‌نام کرده‌اند.",
            running: active ? "بازی شما شروع شده است." : "فصل در جریان است.",
            finished: "فصل به پایان رسید و سطح بازیکنان به‌روز شد.",
          }[state];
  return (
    <section className="kf-league" dir="rtl">
      <header>
        <img src="./cup.webp" alt="" />
        <div>
          <strong>
            {data ? "سطح " + fa(data.level) + " لیگ" : "لیگ هفت‌شب"}
          </strong>
          <p>
            ۸ بازیکن و ۷ شب رقابت. هر شب با یک حریف بازی می‌کنید. با برد دو دست،
            یک امتیاز می‌گیرید.
          </p>
          <span>
            <Clock3 size={16} />
            هر شب ساعت ۲۲ به وقت ایران
          </span>
        </div>
      </header>
      <div className="kl-status" role="status">
        {error || description}
      </div>
      {error ? (
        <button className="kl-action" onClick={() => refresh.current()}>
          <RotateCw size={17} />
          بررسی دوباره
        </button>
      ) : !email ? (
        <button className="kl-action" onClick={login}>
          ورود و ثبت‌نام
        </button>
      ) : active ? (
        <button className="kl-action" onClick={play}>
          ورود به بازی لیگ
        </button>
      ) : (
        (state === "new" || state === "finished") && (
          <button
            className="kl-action"
            disabled={joining}
            onClick={() => refresh.current("join")}
          >
            {state === "finished" ? "ثبت‌نام در فصل بعد" : "ثبت‌نام در لیگ"}
          </button>
        )
      )}
      {!!rows.length && (
        <>
          <h2>جدول گروه من</h2>
          <table aria-label="جدول گروه من">
            <thead>
              <tr>
                {["رتبه", "بازیکن", "سطح", "امتیاز", "تفاضل دست"].map((v) => (
                  <th key={v} scope="col">
                    {v}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.seat} className={p.me ? "kl-mine" : ""}>
                  <td>{fa(p.place)}</td>
                  <td>
                    <bdi>{p.name}</bdi>
                    {p.me && " (من)"}
                  </td>
                  <td>{fa(p.level)}</td>
                  <td>{fa(p.points)}</td>
                  <td dir="ltr">{fa(p.diff)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            در امتیاز مساوی، ابتدا تفاضل دست و سپس ترتیب ثبت‌نام رتبه را تعیین
            می‌کند.
          </p>
        </>
      )}
      {!!games.length && (
        <>
          <h2>بازی‌های من</h2>
          {games.map((f) => (
            <div className="kl-game" key={f.night}>
              <div>
                <bdi>{f.opponent}</bdi>
                <DateTime at={f.at} />
              </div>
              <div>
                {f.done
                  ? { win: "برد", loss: "باخت", none: "بدون امتیاز" }[f.result]
                  : f.game
                    ? "در حال بازی"
                    : "شب " + fa(f.night)}
                <strong>
                  <bdi>{fa(f.score[0])}</bdi> – <bdi>{fa(f.score[1])}</bdi>
                </strong>
              </div>
            </div>
          ))}
        </>
      )}
      {!!fixtures.length && (
        <>
          <h2>نتایج هر شب گروه</h2>
          {[...new Set(fixtures.map((f) => f.night))].map((night) => (
            <Night
              key={night}
              games={fixtures.filter((f) => f.night === night)}
              next={nextNight === night}
            />
          ))}
        </>
      )}
      <button className="kl-ranks" onClick={ranking}>
        <ChartNoAxesColumn size={19} />
        رتبه‌بندی بازیکنان
        <ChevronLeft size={18} />
      </button>
    </section>
  );
}

function Night({ games, next }: { games: Fixture[]; next: boolean }) {
  const [expanded, setExpanded] = useState<boolean>();
  const first = games[0];
  const open = expanded ?? (next || games.every((f) => f.state === "done"));
  return (
    <details open={open}>
      <summary
        onClick={(e) => {
          e.preventDefault();
          setExpanded(!open);
        }}
      >
        شب {fa(first.night)} · <DateTime at={first.at} />
      </summary>
      {games.map((f, i) => (
        <div key={i} className={"kl-pair" + (f.mine ? " kl-mine" : "")}>
          <bdi className={f.winner === 1 ? "kl-win" : ""}>{f.player1}</bdi>
          <div>
            {f.state === "scheduled" ? (
              "–"
            ) : (
              <>
                <bdi>{fa(f.score[0])}</bdi> : <bdi>{fa(f.score[1])}</bdi>
              </>
            )}
            <small>
              {
                {
                  scheduled: "برگزار نشده",
                  pending: "در انتظار شروع دست",
                  playing: "در حال بازی",
                  done: f.winner ? "پایان یافت" : "بدون برنده",
                }[f.state]
              }
            </small>
          </div>
          <bdi className={f.winner === 2 ? "kl-win" : ""}>{f.player2}</bdi>
        </div>
      ))}
    </details>
  );
}
