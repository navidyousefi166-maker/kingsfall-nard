import { useEffect, useRef, useState } from "react";
import {
  Check,
  Crown,
  Crosshair,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Users,
} from "lucide-react";
import {
  accountEmail,
  adminTournament,
  isNardAdmin,
  tournamentRequest,
  tournamentSchedule,
} from "../network.js";
import "./Tournament.css";

type Props = { login: () => void; play: () => void; ranking: () => void };
type Action = "status" | "join" | "withdraw";
type Contest = {
  round: number;
  slot: number;
  phase: "pending" | "ready" | "playing" | "done";
  p1?: number | null;
  p2?: number | null;
  winner?: number | null;
  wins1?: number;
  wins2?: number;
};
type Cup = {
  phase: string;
  starts_at: string;
  server_now: string;
  deadline?: string;
  next_start?: string;
  count: number;
  best_of: number;
  match_phase?: string;
  game_id?: string;
  registered?: boolean;
  eliminated?: boolean;
  champion_self?: boolean;
  champion?: number;
  me?: number;
  usernames?: Record<string, string>;
  total_rounds?: number;
  matches?: Contest[];
};
const fa = (n: number) => Number(n).toLocaleString("fa-IR");
const player = (s: Cup, n: number) => s.usernames?.[n] || "بازیکن " + fa(n);
const format = (n: number) =>
  n === 1 ? "تک‌بازی" : "بهترین از " + fa(n) + " بازی";
const failure = "ارتباط با سرور برقرار نشد. دوباره تلاش کنید.";

function Counter({ cup, anchor }: { cup: Cup; anchor: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) tick((t) => t + 1);
    }, 500);
    return () => window.clearInterval(id);
  }, []);
  const open = cup.phase === "open",
    ready = cup.match_phase === "ready";
  const end = open ? cup.starts_at : ready ? cup.deadline : cup.next_start;
  const left = Math.max(
    0,
    Math.ceil(
      (Date.parse(end || "") -
        Date.parse(cup.server_now) -
        performance.now() +
        anchor) /
        1000,
    ),
  );
  return (
    <div className="cup-clock">
      <span>
        {open ? "تا شروع تورنمنت" : ready ? "مهلت تشکیل مسابقه" : "تا دورهٔ بعد"}
      </span>
      <b dir="ltr">
        {Number.isFinite(left)
          ? [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60]
              .map((n) => String(n).padStart(2, "0"))
              .join(":")
          : "—"}
      </b>
      {open && cup.starts_at && (
        <small>
          {new Date(cup.starts_at).toLocaleString("fa-IR", {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </small>
      )}
    </div>
  );
}

function Bracket({ cup: s }: { cup: Cup }) {
  const body = useRef<HTMLDivElement>(null);
  const rounds = s.total_rounds || 0;
  if (s.phase === "open" || !s.matches?.length || rounds < 1) return null;
  const entries = new Map(s.matches.map((m) => [m.round + "-" + m.slot, m]));
  const own = (m: Contest) => s.me != null && (s.me === m.p1 || s.me === m.p2);
  function focus() {
    const viewport = body.current;
    const cards = viewport?.querySelectorAll<HTMLElement>(".mine");
    const last = cards?.[cards.length - 1];
    if (!viewport || !last) return;
    const box = viewport.getBoundingClientRect(),
      target = last.getBoundingClientRect();
    viewport.scrollTo({
      left:
        viewport.scrollLeft +
        target.left -
        box.left -
        (viewport.clientWidth - target.width) / 2,
      top:
        viewport.scrollTop +
        target.top -
        box.top -
        (viewport.clientHeight - target.height) / 2,
      behavior:
        document.querySelector(".quiet") ||
        matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
    });
  }
  return (
    <>
      <div className="cup-row">
        <h3>مسیر قهرمانی</h3>
        {s.matches.some(own) && (
          <button onClick={focus}>
            <Crosshair size={16} />
            مسابقهٔ من
          </button>
        )}
      </div>
      <small>برای دیدن مراحل بعدی جدول را به دو طرف بکشید.</small>
      <div
        role="region"
        aria-label="جدول حذفی"
        tabIndex={0}
        className="cup-scroll"
        ref={body}
        dir="ltr"
      >
        {Array.from({ length: rounds }, (_, r) => {
          const count = 2 ** (rounds - r - 1);
          return (
            <div className="cup-stage" key={r}>
              <h4 dir="rtl">
                {["فینال", "نیمه‌نهایی", "یک‌چهارم نهایی"][rounds - r - 1] ||
                  "مرحلهٔ " + fa(r + 1)}
              </h4>
              {Array.from({ length: count }, (_, i) => {
                const m: Contest = entries.get(r + 1 + "-" + (i + 1)) || {
                  round: r + 1,
                  slot: i + 1,
                  phase: "pending",
                };
                const caption = {
                  ready: "آماده‌سازی",
                  pending: "انتظار حریف",
                  playing: "در حال بازی",
                  done:
                    m.winner == null
                      ? "بدون برنده"
                      : m.p1 == null || m.p2 == null
                        ? "صعود بدون مسابقه"
                        : "پایان بازی",
                }[m.phase];
                return (
                  <div
                    className="cup-pair"
                    style={{ height: 132 * 2 ** r }}
                    key={i}
                  >
                    <div
                      dir="rtl"
                      className={
                        "cup-card " + m.phase + (own(m) ? " mine" : "")
                      }
                    >
                      {[m.p1, m.p2].map((p, j) => {
                        const winner =
                          p != null && m.phase === "done" && m.winner === p;
                        const name =
                          p == null
                            ? m.phase === "pending"
                              ? "در انتظار حریف"
                              : "بدون بازیکن"
                            : player(s, p);
                        return (
                          <div key={j} className={winner ? "won" : ""}>
                            <bdi title={name}>{name}</bdi>
                            {p != null && s.me === p && <small>شما</small>}
                            {winner && <Check size={15} aria-label="برنده" />}
                            <b>
                              {p == null
                                ? "—"
                                : fa((j === 0 ? m.wins1 : m.wins2) || 0)}
                            </b>
                          </div>
                        );
                      })}
                      <small>{caption}</small>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}

function Admin({ email }: { email: string }) {
  const [value, setValue] = useState<number>();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const version = useRef(0);
  useEffect(() => {
    async function verify() {
      if (document.hidden) return;
      const id = ++version.current;
      setValue(undefined);
      setSaving(false);
      try {
        if (
          !(await isNardAdmin()) ||
          id !== version.current ||
          email !== accountEmail()
        )
          return;
        const current = await adminTournament();
        if (id === version.current && email === accountEmail())
          setValue(Number(current));
      } catch {
        if (id === version.current)
          setMessage("بررسی دسترسی مدیریت انجام نشد.");
      }
    }
    void verify();
    window.addEventListener("pageshow", verify);
    window.addEventListener("storage", verify);
    document.addEventListener("visibilitychange", verify);
    return () => {
      ++version.current;
      window.removeEventListener("pageshow", verify);
      window.removeEventListener("storage", verify);
      document.removeEventListener("visibilitychange", verify);
    };
  }, [email]);
  async function save() {
    if (saving || !value || email !== accountEmail()) return;
    const id = version.current;
    setSaving(true);
    setMessage("");
    try {
      const updated = await adminTournament(value);
      if (id === version.current && email === accountEmail()) {
        setValue(Number(updated));
        setMessage("تنظیمات ذخیره شد.");
      }
    } catch {
      if (id === version.current) setMessage("ذخیرهٔ تنظیمات انجام نشد.");
    } finally {
      if (id === version.current) setSaving(false);
    }
  }
  if (value == null) return null;
  return (
    <details className="cup-admin">
      <summary>
        <ShieldCheck size={18} />
        مدیریت تورنمنت
      </summary>
      <label>
        فرمت دور بعد
        <select
          disabled={saving}
          value={value}
          onChange={(event) => {
            setValue(Number(event.target.value));
            setMessage("");
          }}
        >
          {[1, 3, 5, 7].map((n) => (
            <option key={n} value={n}>
              {format(n)} • {fa((n + 1) / 2)} برد برای صعود
            </option>
          ))}
        </select>
      </label>
      <button disabled={saving} onClick={save}>
        {saving ? "در حال ذخیره…" : "ذخیرهٔ تنظیمات"}
      </button>
      <p role="status">{message}</p>
    </details>
  );
}

function status(s: Cup) {
  if (s.phase === "open")
    return s.registered ? "ثبت‌نام شما انجام شد." : "ثبت‌نام باز است.";
  if (s.champion_self) return "قهرمان این دوره شدید!";
  if (s.phase === "done") return "این دوره پایان یافت.";
  if (s.eliminated) return "از این دوره حذف شدید.";
  if (!s.registered) return "مسابقات این دوره در جریان است.";
  if (s.match_phase === "pending") return "در انتظار مشخص شدن حریف بعدی";
  if (s.match_phase === "playing") return "مسابقهٔ شما آماده است.";
  return "به محض آماده شدن مسابقه وارد بازی می‌شوید.";
}

export default function Tournament({ login, play, ranking }: Props) {
  const [email, setEmail] = useState(accountEmail);
  const [result, setResult] = useState<{ data: Cup; anchor: number }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<Action>();
  const request = useRef<(action: Action) => void>(() => {});
  useEffect(() => {
    let active = true,
      revision = 0,
      pending = false,
      reading = false,
      timer: number,
      delay = 2000;
    function schedule() {
      window.clearTimeout(timer);
      if (active && !document.hidden)
        timer = window.setTimeout(() => load("status"), delay);
    }
    async function load(action: Action) {
      if (
        !active ||
        pending ||
        document.hidden ||
        (reading && action === "status")
      )
        return;
      if (accountEmail() !== email) {
        setEmail(accountEmail());
        return;
      }
      window.clearTimeout(timer);
      const id = ++revision;
      if (action === "status") reading = true;
      else {
        pending = true;
        setBusy(action);
        setError("");
      }
      try {
        const data: Cup = email
          ? await tournamentRequest(action)
          : await tournamentSchedule();
        if (!active || id !== revision || email !== accountEmail()) return;
        if (!data) throw Error();
        setResult({
          data: email ? data : { ...data, phase: "open" },
          anchor: performance.now(),
        });
        setError("");
        delay = email ? 2000 : 10000;
      } catch {
        if (active && id === revision) {
          setError(
            action === "status"
              ? failure
              : "درخواست تأیید نشد. وضعیت ثبت‌نام را دوباره بررسی کنید.",
          );
          delay = Math.min(30000, delay * 2);
        }
      } finally {
        if (action === "status") reading = false;
        else {
          pending = false;
          if (active) setBusy(undefined);
        }
        if (active && id === revision) schedule();
      }
    }
    function wake() {
      if (accountEmail() !== email) {
        setEmail(accountEmail());
        return;
      }
      if (!document.hidden) void load("status");
    }
    request.current = load;
    setResult(undefined);
    setError("");
    setBusy(undefined);
    wake();
    window.addEventListener("storage", wake);
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener("storage", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("pageshow", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [email]);
  const s = result?.data;
  const playing = s?.game_id && s.match_phase === "playing";
  return (
    <section className="kf-cup" dir="rtl">
      <div className="cup-hero">
        <img src="./cup.webp" alt="" />
        {result ? (
          <Counter cup={result.data} anchor={result.anchor} />
        ) : (
          <span>{error ? "زمان در دسترس نیست" : "دریافت زمان شروع…"}</span>
        )}
      </div>
      {s && (
        <div className="cup-row">
          <span>
            <Users size={16} />
            {fa(s.count)} نفر
          </span>
          <span>{format(s.best_of)}</span>
          <span>هر ۸ ساعت</span>
        </div>
      )}
      <p role="status">
        {error ||
          (busy
            ? busy === "join"
              ? "در حال ثبت‌نام…"
              : "در حال لغو ثبت‌نام…"
            : !email
              ? "برای ثبت‌نام رایگان وارد حساب خود شوید."
              : s
                ? status(s)
                : "دریافت وضعیت تورنمنت…")}
      </p>
      {!email ? (
        <button className="cup-cta" onClick={login}>
          ورود و ثبت‌نام
        </button>
      ) : playing ? (
        <button className="cup-cta" onClick={play}>
          ورود به مسابقه
        </button>
      ) : s?.registered && s.phase === "open" ? (
        <button
          className="cup-cta"
          disabled={!!busy}
          onClick={() => request.current("withdraw")}
        >
          لغو ثبت‌نام
        </button>
      ) : s && (!s.registered || s.eliminated || s.phase === "done") ? (
        <button
          className="cup-cta"
          disabled={!!busy}
          onClick={() => request.current("join")}
        >
          {s.phase === "open" ? "ثبت‌نام رایگان" : "ثبت‌نام دورهٔ بعد"}
        </button>
      ) : null}
      {s && s.champion != null && s.phase === "done" && (
        <div className="cup-champion">
          <Crown />
          {player(s, s.champion)}، قهرمان این دوره
        </div>
      )}
      {s && <Bracket cup={s} />}
      <div className="cup-row">
        <button onClick={ranking}>
          <Trophy size={17} />
          رتبه‌بندی
        </button>
        <button disabled={!!busy} onClick={() => request.current("status")}>
          <RefreshCw size={17} />
          به‌روزرسانی
        </button>
      </div>
      {email && <Admin email={email} />}
    </section>
  );
}
