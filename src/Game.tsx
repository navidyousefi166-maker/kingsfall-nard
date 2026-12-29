import { groupMode } from "./telegram";
import type { Assignment } from "./Competition";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { watchTurnClock } from "./turnClock";
import {
  ArrowLeft,
  Bot,
  ChartNoAxesColumn,
  Clock3,
  Crown,
  Dices,
  Flag,
  Lightbulb,
  LoaderCircle,
  Settings,
  Trophy,
  Undo2,
  BookOpen,
} from "lucide-react";
import { matchSessionKey } from "../network.js";
import { legal, side, pips, chooseMove } from "../rules.js";
import {
  duration,
  endReason,
  fresh,
  isDone,
  localMove,
  localRoll,
  ownTurn,
  type Match,
  type Mode,
  type Move,
} from "./match";
import { useMatch } from "./useMatch";
import Board from "./Board";
import "./Game.css";

type Props = {
  assignment?: Assignment;
  mode: Mode;
  back: () => void;
  settings: () => void;
  guide: () => void;
  sound: boolean;
  motion: boolean;
  haptic: boolean;
};
const labels = {
  online: "بازی آنلاین",
  easy: "آسان",
  medium: "متوسط",
  hard: "سخت",
};
const fa = (n: number) => n.toLocaleString("fa-IR");
const die = () => 1 + Math.floor(Math.random() * 6);
const clock = (s: number) =>
  [Math.floor(s / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":");

function remember(m: Match, mode: Mode, opponent: string) {
  try {
    const key = "kf-history:" + (matchSessionKey() || "guest");
    const rows: { id: string }[] = JSON.parse(
      localStorage.getItem(key) || "[]",
    );
    if (!rows.some((row) => row.id === m.id)) {
      const item = {
        id: m.id,
        mode,
        at: Date.now(),
        opponent,
        reason: endReason(m),
        win: m.seat === m.winner,
      };
      localStorage.setItem(key, JSON.stringify([item, ...rows]));
    }
  } catch {
    /* Private browsing may disable localStorage. */
  }
}

function useEffects(m: Match, sound: boolean, haptic: boolean) {
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!sound || !window.AudioContext) return;
    function unlock() {
      try {
        const ctx = (audio.current ??= new AudioContext());
        if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      } catch {
        /* Audio not available. */
      }
    }
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      void audio.current?.close();
      audio.current = null;
    };
  }, [sound]);
  const prior = useRef(m);
  useEffect(() => {
    const before = prior.current;
    prior.current = m;
    const rolled = m.rollId !== before.rollId;
    if (!rolled && before.b.p.join() === m.b.p.join()) return;
    if (haptic && navigator.userActivation?.hasBeenActive)
      navigator.vibrate?.(rolled ? [14, 30, 10] : 9);
    const ctx = audio.current;
    if (!sound || !ctx || ctx.state !== "running") return;
    // A series of short resonant wood impacts, progressively closer together.
    const timings = rolled
      ? [0, 0.093, 0.149, 0.27, 0.325, 0.388, 0.421]
      : [0.08];
    timings.forEach((offset, i) => {
      const buffer = ctx.createBuffer(
        1,
        Math.floor(ctx.sampleRate * 0.095),
        ctx.sampleRate,
      );
      const wave = buffer.getChannelData(0);
      const pitch = (rolled ? 880 : 490) * (1 + Math.random() * 0.22);
      for (let j = 0; j < wave.length; j++) {
        const t = j / ctx.sampleRate,
          phase = 2 * Math.PI * pitch * t;
        const hit = (Math.random() - 0.5) * Math.exp(-t * 480);
        wave[j] =
          (0.53 - i * 0.047) *
          (hit +
            0.42 * Math.sin(phase) * Math.exp(-t * 80) +
            0.28 * Math.sin(phase * 2.7) * Math.exp(-t * 164));
      }
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(ctx.destination);
      node.start(ctx.currentTime + offset);
    });
  }, [m, sound, haptic]);
}

export default function Game({
  assignment,
  mode,
  back,
  guide,
  settings,
  sound,
  motion,
  haptic,
}: Props) {
  const online = mode === "online";
  const {
    game: m,
    setGame,
    busy,
    warning,
    rematch,
    profiles,
    act,
  } = useMatch(online, back, assignment?.gameId);
  const [now, tick] = useState(Date.now);
  const [rolling, setRolling] = useState(false);
  const [undo, setUndo] = useState<Match[]>([]);
  const [suggestion, suggest] = useState<Move>();
  const [confirming, confirm] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title =
    assignment?.kind === "league"
      ? "لیگ شبانه"
      : assignment?.kind === "tournament" || m.tournament_id
        ? "تورنمنت"
        : online
          ? "بازی آنلاین"
          : "بازی با رایانه";
  const searching =
    online && (m.phase === "waiting" || m.id.startsWith("cpu-"));
  const playing = !searching && !isDone(m);
  // Telegram matches started before per-turn clocks retain their time bank.
  const clockMs = groupMode ? (m.turnMs ?? 300_000) : duration;
  const seconds = m.deadline
    ? Math.ceil(Math.min(clockMs, Math.max(0, m.deadline - now)) / 1000)
    : clockMs / 1000;
  const mine = ownTurn(m);
  const opponent = online ? profiles.opponent_username || "حریف" : "رایانه";
  const input =
    playing &&
    mine &&
    !busy &&
    !warning &&
    !rolling &&
    !m.tournament_waiting &&
    seconds > 0;
  const moves = useMemo<Move[]>(
    () => (input && m.phase === "move" ? legal(m.b, m.t, m.ds) : []),
    [input, m],
  );
  useEffects(m, sound, haptic);
  useEffect(() => {
    if (playing && m.deadline) return watchTurnClock(m.deadline, tick);
  }, [playing, m.deadline]);
  useEffect(() => {
    if (!playing || seconds > 0) return;
    if (online) act("status");
    else
      setGame((prev) => ({
        ...prev,
        phase: "done",
        winner: -prev.t,
        end_reason: "timeout",
      }));
  }, [playing, seconds, online, act, setGame]);
  useLayoutEffect(() => {
    if (!motion || !m.rollId) {
      setRolling(false);
      return;
    }
    setRolling(true);
    const id = window.setTimeout(() => setRolling(false), 870);
    return () => window.clearTimeout(id);
  }, [motion, m.id, m.rollId]);
  useEffect(() => {
    if (!online && playing && !mine && !rolling) {
      const id = window.setTimeout(
        () => {
          if (m.deadline && Date.now() >= m.deadline) return;
          if (m.phase === "roll") setGame(localRoll(m, die(), die()));
          if (m.phase === "move")
            setGame(localMove(m, chooseMove(m.b, m.t, m.ds, mode)));
        },
        motion ? 590 : 350,
      );
      return () => window.clearTimeout(id);
    }
  }, [mine, m, online, playing, rolling, motion, mode, setGame]);
  useEffect(() => {
    if (!groupMode && isDone(m)) remember(m, mode, opponent);
  }, [m, mode, opponent]);
  useEffect(() => {
    if (confirming && !isDone(m)) dialog.current?.showModal();
    else dialog.current?.close();
  }, [confirming, m]);

  function roll() {
    if (
      !input ||
      m.phase !== "roll" ||
      (m.deadline && Date.now() >= m.deadline)
    )
      return;
    setUndo([]);
    suggest(undefined);
    if (online) act("roll");
    else setGame(localRoll(m, die(), die()));
  }
  const move = useCallback(
    (step: Move) => {
      if (
        !moves.some(
          (x) => x.from === step.from && x.to === step.to && x.d === step.d,
        ) ||
        (m.deadline && Date.now() >= m.deadline)
      )
        return;
      suggest(undefined);
      if (online) act("move", step);
      else {
        const next = localMove(m, step);
        setUndo(next.t === m.t && !isDone(next) ? [...undo, m] : []);
        setGame(next);
      }
    },
    [moves, m, online, act, undo, setGame],
  );
  function surrender() {
    confirm(false);
    if (online) act("leave");
    else setGame({ ...m, phase: "left", winner: -1 });
  }
  function restart() {
    if (online) {
      act("offer");
      return;
    }
    setUndo([]);
    suggest(undefined);
    tick(Date.now());
    setGame(fresh());
  }
  function player(self: boolean) {
    const t = self ? m.seat : -m.seat;
    const avatar = self ? profiles.self : profiles.opponent;
    const running =
      playing && (m.opening_pending ? !m.opening_rolls?.[side(t)] : m.t === t);
    const left = running
      ? seconds
      : groupMode
        ? Math.ceil((profiles.clocks?.[side(t)] ?? clockMs) / 1000)
        : duration / 1000;
    return (
      <div key={t} className={"kf-player" + (running ? " current" : "")}>
        <div>
          <span className="kf-face">
            {avatar ? (
              <img src={"data:image/jpeg;base64," + avatar} alt="" />
            ) : self ? (
              <img src="./king.webp" alt="" />
            ) : online ? (
              <Crown />
            ) : (
              <Bot />
            )}
          </span>
          <div dir="rtl">
            <strong dir="auto">
              {self ? profiles.self_username || "شما" : opponent}
            </strong>
            <small>
              <i className={t === 1 ? "ivory" : ""} />
              {!online && !self ? labels[mode] : t === 1 ? "عاجی" : "مشکی"}
            </small>
            <span title="فاصله تا خروج">{fa(pips(m.b, t))} پیپ</span>
          </div>
        </div>
        <div className={"kf-clock" + (left <= 5 ? " urgent" : "")} role="timer">
          <Clock3 size={14} />
          <b dir="ltr">{m.deadline || !online ? clock(left) : "—"}</b>
          <progress value={left} max={clockMs / 1000} />
        </div>
      </div>
    );
  }
  if (searching)
    return (
      <section className="kf-game kf-search" dir="rtl">
        <div>
          <img src="./crown.svg" alt="Kingsfall" />
          <h2>
            {groupMode
              ? "تخته‌نرد گروه"
              : assignment
                ? "در حال ورود به مسابقه"
                : "در جست‌وجوی حریف"}
          </h2>
          <LoaderCircle className={motion ? "kf-spin" : ""} />
          <p role="status">{warning || title}</p>
          <button onClick={() => (assignment ? back() : act("cancel"))}>
            {groupMode ? "بستن" : assignment ? "بازگشت" : "لغو جست‌وجو"}
          </button>
        </div>
      </section>
    );
  const message =
    warning ||
    (m.tournament_waiting
      ? "در انتظار حریف"
      : m.opening_pending
        ? !mine
          ? "منتظر تاس حریف"
          : m.rolled.length === 2 && m.rolled[0] === m.rolled[1]
            ? "مساوی شد، دوباره تاس بریزید"
            : "تاس آغازین • عدد بزرگ‌تر شروع می‌کند"
        : mine
          ? m.phase === "roll"
            ? "نوبت شماست، تاس بریزید"
            : suggestion && moves.length
              ? "مهره و مقصد پیشنهادی روشن شده‌اند"
              : "مهره را بکشید یا خانهٔ مقصد را لمس کنید"
          : "نوبت " + opponent);
  return (
    <section className="kf-game" dir="rtl">
      <div className="kf-match-shell">
        <div className="kf-top" dir="ltr">
          <button onClick={() => confirm(true)} aria-label="خروج از بازی">
            <ArrowLeft />
          </button>
          <span>
            <img src="./crown.svg" alt="" />{" "}
            <b>
              Kingsfall<small>Backgammon</small>
            </b>
          </span>
          <strong dir="rtl">
            <i />
            {title}
          </strong>
          <button onClick={guide} aria-label="قوانین بازی">
            <BookOpen />
          </button>
        </div>
        <div className="kf-score" dir="ltr">
          {player(true)}
          <div>
            <Dices />
            <b>
              {fa(m.b.off[side(m.seat)])} – {fa(m.b.off[side(-m.seat)])}
            </b>
            <small>خارج شده</small>
          </div>
          {player(false)}
        </div>
        <div className="kf-playfield" dir="ltr">
          <Board
            board={m.b}
            turn={m.t}
            moves={moves}
            onMove={move}
            dice={m.rolled}
            rollId={m.rollId}
            motion={motion}
            flip={m.seat === -1}
            hint={moves.length ? suggestion : undefined}
          />
        </div>
        <div className="kf-actions" dir="ltr">
          <button onClick={() => confirm(true)}>
            <Flag />
            تسلیم
          </button>
          {online ? (
            <button onClick={guide}>
              <BookOpen />
              قوانین
            </button>
          ) : (
            <button
              disabled={!input || !undo.length}
              onClick={() => {
                setGame(undo[undo.length - 1]);
                setUndo(undo.slice(0, -1));
                suggest(undefined);
              }}
            >
              <Undo2 />
              بازگشت
            </button>
          )}
          <button
            className="kf-roll"
            disabled={!input || m.phase !== "roll"}
            onClick={roll}
          >
            <Dices />
            {rolling
              ? "پرتاب"
              : !mine
                ? "حریف"
                : m.phase === "move"
                  ? "حرکت"
                  : "تاس بریز"}
          </button>
          <button
            onClick={() =>
              moves.length
                ? suggest(chooseMove(m.b, m.t, m.ds, "hard"))
                : guide()
            }
          >
            <Lightbulb />
            راهنما
          </button>
          <button onClick={settings}>
            <Settings />
            تنظیمات
          </button>
        </div>
        <div className="kf-notice" role="status">
          <ChartNoAxesColumn />
          <span>{message}</span>
          <b dir="ltr">{m.ds.map(fa).join(" · ")}</b>
        </div>
      </div>
      <dialog
        ref={dialog}
        className="kf-dialog"
        onCancel={() => confirm(false)}
      >
        <Flag />
        <h2>تسلیم می‌شوید؟</h2>
        <p>برد به حریف می‌رسد.</p>
        <button onClick={() => confirm(false)}>ادامهٔ بازی</button>
        <button disabled={busy} onClick={surrender}>
          تسلیم
        </button>
      </dialog>
      {isDone(m) && (
        <div className="kf-finish" role="dialog" aria-modal="true">
          <div className="kf-dialog">
            {m.winner === m.seat ? <Trophy /> : <Flag />}
            <h2>{m.winner === m.seat ? "پیروز شدید" : "شکست خوردید"}</h2>
            <p>{endReason(m)}</p>
            <p role="status">{warning || rematch}</p>
            {!groupMode &&
              !assignment &&
              !m.tournament_id &&
              rematch !== "فرصت بازی مجدد پایان یافت" && (
                <button
                  disabled={busy || rematch === "در انتظار پاسخ حریف"}
                  onClick={restart}
                >
                  بازی مجدد
                </button>
              )}
            <button
              onClick={() => {
                if (online && !assignment && !m.tournament_id && !warning)
                  act("decline");
                else back();
              }}
            >
              {groupMode ? "بستن" : assignment ? "بازگشت به " + title : "خانه"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
