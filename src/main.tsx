import { groupMode, closeGroup } from "./telegram";
import {
  Competitions,
  Countdown,
  useAssignments,
  type Assignment,
} from "./Competition";
import { Solid } from "./Solid";
import {
  lazy,
  Suspense,
  useState,
  useRef,
  useEffect,
  useCallback,
} from "react";
import { createRoot } from "react-dom/client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  Menu,
  Bell,
  Gamepad2,
  Crown,
  UserRound,
  ChartNoAxesColumn,
  Home as House,
  Trophy,
  Shield,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Play,
  Bot,
  Wifi,
  BookOpen,
  Settings,
  Coins,
  History,
  ArrowLeft,
  X,
  Receipt,
  Volume2,
  Vibrate,
  Sparkles,
  Globe,
} from "lucide-react";
import { accountEmail, matchSessionKey } from "../network.js";
import Account, { summary, watchRecovery } from "./Account";
import type { Mode } from "./match";
import "./style.css";
const League = lazy(() => import("./League")),
  Tournament = lazy(() => import("./Tournament"));
const Jewel = lazy(() => import("./Jewel")),
  Game = lazy(() => import("./Game"));
type Preferences = { sound: boolean; haptic: boolean; motion: boolean };
const usePrefs = create<Preferences>()(
  persist<Preferences>(
    () => ({
      sound: true,
      haptic: true,
      motion: !matchMedia("(prefers-reduced-motion: reduce)").matches,
    }),
    { name: "kf-effects" },
  ),
);
const labels = {
  home: "خانه",
  cpu: "بازی با کامپیوتر",
  training: "تمرین",
  profile: "پروفایل",
  ranking: "رتبه‌بندی",
  history: "تاریخچهٔ مسابقات",
  events: "مسابقات",
  league: "لیگ شبانه",
  tournament: "تورنمنت",
  shop: "فروشگاه توکن",
  purchases: "تاریخچه خرید",
  guide: "راهنما",
  settings: "تنظیمات",
  menu: "منو",
  alerts: "اعلان‌ها",
  online: "بازی آنلاین",
};
type Page = keyof typeof labels;
type Go = (p: Page) => void;
const icons = {
  home: House,
  cpu: Bot,
  training: Gamepad2,
  profile: UserRound,
  ranking: ChartNoAxesColumn,
  history: History,
  events: Trophy,
  league: Shield,
  tournament: Trophy,
  shop: Coins,
  purchases: Receipt,
  guide: BookOpen,
  settings: Settings,
  menu: Menu,
  alerts: Bell,
  online: Globe,
};
const nav: Page[] = ["events", "cpu", "home", "ranking", "profile"];
const menu: Page[] = [
  "profile",
  "online",
  "cpu",
  "league",
  "tournament",
  "history",
  "ranking",
  "shop",
  "purchases",
  "guide",
  "settings",
];
const cards = [
  ["online", "table"],
  ["events", "cup"],
  ["shop", "coins"],
  ["training", "target"],
  ["cpu", "robot"],
] as const;
const fa = (n: number) => n.toLocaleString("fa-IR");
const guest = { name: "مهمان", logged: false, rankings: [] };
function Logo() {
  return (
    <span className="brand" dir="ltr">
      <img src="./crown.svg" alt="" />
      <span>
        Kingsfall<small>Backgammon</small>
      </span>
    </span>
  );
}
function slot(x: number) {
  const stops = [-45, -37.4, -29, -18.5, 20.5, 31, 40];
  const i = Math.floor(x) + 3;
  return (
    stops[i] + ((stops[i + 1] ?? stops[i]) - stops[i]) * (x - Math.floor(x))
  );
}
// The tournament panel is hidden by CSS below 820px. Do not mount its
// timer or request its schedule until the panel can actually be seen.
function LobbyCountdown() {
  const [wide, setWide] = useState(() => matchMedia("(min-width: 820px)").matches);
  useEffect(() => {
    const media = matchMedia("(min-width: 820px)");
    const sync = () => setWide(media.matches);
    media.addEventListener("change", sync);
    sync();
    return () => media.removeEventListener("change", sync);
  }, []);
  return wide ? <Countdown /> : null;
}

function Lobby({
  user,
  go,
  paused,
}: {
  paused: boolean;
  user: Awaited<ReturnType<typeof summary>>;
  go: Go;
}) {
  const [active, set] = useState(0),
    [dx, shift] = useState(0);
  const drag = useRef({ x: 0, id: -1, moved: false });
  const pick = (delta: number) => set((i) => (i + delta + 5) % 5);
  const selected = cards[active][0];
  const motionOn = usePrefs((s) => s.motion);
  return (
    <main className="lobby" data-paused={paused}>
      <header className="mast">
        <button
          aria-label="منو"
          className="hamburger"
          onClick={() => go("menu")}
        >
          <Menu />
        </button>
        <Logo />
        <nav>
          {(["home", "cpu", "events", "ranking", "guide"] as Page[]).map(
            (p) => (
              <button key={p} onClick={() => go(p)}>
                {p === "cpu" ? "بازی" : labels[p]}
              </button>
            ),
          )}
        </nav>
        <button
          className="bell"
          aria-label="اعلان‌ها"
          onClick={() => go("alerts")}
        >
          <Bell />
        </button>
        <button
          className="player"
          onClick={() => go(innerWidth >= 820 ? "menu" : "profile")}
        >
          <img alt="" src={user.avatar || "./king.webp"} />
          <span>
            {user.name}
            <small>{user.logged ? "حساب من" : "ورود و ثبت‌نام"}</small>
          </span>
          <ChevronDown />
        </button>
        <button className="purse" onClick={() => go("shop")}>
          <Coins />
          <span>{user.balance == null ? "توکن" : fa(user.balance)}</span>
          <Plus />
        </button>
      </header>
      <section className="show" aria-label="انتخاب بازی">
        <div className="plinth" />
        <div className="orbit backring" />
        <Suspense
          fallback={
            <div className="jewel faceted">
              <Solid />
            </div>
          }
        >
          <Jewel motion={motionOn} paused={paused} />
        </Suspense>
        <div className="orbit front" />
        <div
          className="deck"
          dir="ltr"
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, id: e.pointerId, moved: false };
          }}
          onPointerMove={(e) => {
            const s = drag.current;
            if (e.pointerId !== s.id) return;
            const d = e.clientX - s.x;
            if (Math.abs(d) > 6) {
              s.moved = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }
            if (s.moved)
              shift(
                Math.max(-1, Math.min(1, d / (innerWidth < 820 ? 105 : 190))),
              );
          }}
          onPointerCancel={() => {
            drag.current.id = -1;
            shift(0);
          }}
          onPointerUp={() => {
            drag.current.id = -1;
            if (Math.abs(dx) > 0.32) pick(-Math.sign(dx));
            shift(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") pick(1);
            if (e.key === "ArrowLeft") pick(-1);
          }}
        >
          {cards.map(([name, img], i) => {
            const index = ((i - active + 7) % 5) - 2,
              x = index + dx,
              a = Math.abs(x);
            return (
              <button
                key={name}
                dir="rtl"
                aria-pressed={i === active}
                onClick={(e) => {
                  if (e.detail && drag.current.moved) return;
                  i === active ? go(name) : set(i);
                }}
                className={"mode " + (dx ? "dragging" : "")}
                style={
                  {
                    "--slot": slot(x) + "em",
                    "--x": x,
                    "--a": a,
                    "--offset": Math.sign(x) * Math.min(a, 1),
                    "--scale": 1 - 0.17 * a,
                    "--angle": x * 5 + "deg",
                    zIndex: Math.round(20 - a * 5),
                  } as React.CSSProperties
                }
              >
                <img draggable={false} src={"./" + img + ".webp"} alt="" />
                <strong>{name === "cpu" ? "کامپیوتر" : labels[name]}</strong>
                {active === i && (name === "online" ? <Wifi /> : <Crown />)}
              </button>
            );
          })}
        </div>
        <button className="prev" aria-label="قبلی" onClick={() => pick(-1)}>
          <ChevronLeft />
        </button>
        <button className="next" aria-label="بعدی" onClick={() => pick(1)}>
          <ChevronRight />
        </button>
        <div className="marks" dir="ltr">
          {cards.map(([p], i) => (
            <i key={p} className={i === active ? "on" : ""} />
          ))}
        </div>
      </section>
      <div className="launch">
        <button className="gold" onClick={() => go(selected)}>
          <Play fill="currentColor" />
          {selected === "events" || selected === "shop"
            ? labels[selected]
            : "شروع بازی"}
        </button>
        <button
          className="pearl"
          onClick={() => go(selected === "cpu" ? "online" : "cpu")}
        >
          {selected === "cpu" ? <Globe /> : <Bot />}
          {selected === "cpu" ? labels.online : labels.cpu}
        </button>
      </div>
      <section className="highlights">
        <button className="mount panel" onClick={() => go("tournament")}>
          <strong>تورنمنت</strong>
          {!paused && <LobbyCountdown />}
          <span>
            ورود به تورنمنت <ChevronLeft />
          </span>
        </button>
        <button className="panel leaders" onClick={() => go("ranking")}>
          <strong>
            <Crown />
            جدول برترین‌ها
          </strong>
          {user.rankings.length ? (
            user.rankings.slice(0, 3).map((r, i) => (
              <span key={i}>
                <b>{fa(r.rank)}</b>
                {r.name}
                <Crown />
                {fa(r.score)}
              </span>
            ))
          ) : (
            <span className="empty">
              مشاهدهٔ رتبه‌بندی بازیکنان <ChevronLeft />
            </span>
          )}
        </button>
        <button className="panel duel" onClick={() => go("cpu")}>
          <strong>
            <Bot />
            نبرد با کامپیوتر
          </strong>
          <span>
            <b>
              <img alt="" src={user.avatar || "./king.webp"} />
              {user.name}
            </b>
            <em>VS</em>
            <b>
              <img alt="" src="./robot.webp" />
              کامپیوتر
            </b>
          </span>
        </button>
      </section>
      <nav className="dock">
        {nav.map((p) => {
          const Icon = icons[p];
          return (
            <button key={p} onClick={() => go(p)}>
              <Icon />
              {p === "cpu" ? "بازی" : labels[p]}
            </button>
          );
        })}
      </nav>
    </main>
  );
}
function Guide() {
  return (
    <article className="guide">
      {[
        [
          "شروع مسابقه",
          "هر بازیکن یک تاس می‌ریزد. عدد بزرگ‌تر با هر دو تاس بازی را شروع می‌کند. در صورت تساوی دوباره تاس بریزید.",
        ],
        [
          "حرکت مهره",
          "مهرهٔ روشن‌شده را لمس کنید و یکی از خانه‌های مجاز را بزنید یا مهره را بکشید. هر تاس یک حرکت جداست. با جفت، چهار حرکت دارید. تا جای ممکن هر دو تاس را بازی کنید. اگر فقط یکی قابل استفاده است و حق انتخاب دارید، عدد بزرگ‌تر اجباری است.",
        ],
        [
          "زدن و ورود",
          "خانه‌ای با دو مهرهٔ حریف بسته است. با فرود روی مهرهٔ تنها، آن را به میله می‌فرستید. ابتدا تمام مهره‌های روی میله را با تاس مناسب وارد زمین حریف کنید.",
        ],
        [
          "خروج و برد",
          "وقتی همهٔ مهره‌ها در شش خانهٔ آخر باشند، می‌توانید آن‌ها را با عدد دقیق یا برای دورترین مهره با عدد بزرگ‌تر خارج کنید. اولین نفری که ۱۵ مهره خارج کند برنده است.",
        ],
        [
          "مارس و مارس سیاه",
          "اگر حریف هنوز مهره‌ای خارج نکرده باشد، مارس می‌شود. اگر هم‌زمان مهره‌ای روی میله یا در خانهٔ داخلی شما داشته باشد، مارس سیاه است.",
        ],
      ].map(([t, d]) => (
        <section key={t}>
          <strong>{t}</strong>
          <p>{d}</p>
        </section>
      ))}
    </article>
  );
}
function Alerts({ go }: { go: Go }) {
  let last;
  try {
    last = JSON.parse(
      localStorage.getItem("kf-history:" + (matchSessionKey() || "guest")) ||
        "[]",
    )[0];
  } catch {
    /* Storage disabled */
  }
  return (
    <>
      {!navigator.onLine && <p>اتصال اینترنت قطع است.</p>}
      {last && typeof last.opponent === "string" ? (
        <button className="option" onClick={() => go("history")}>
          <Trophy />
          {last.win ? "برد" : "باخت"} مقابل {last.opponent}
          <ChevronLeft />
        </button>
      ) : (
        <p>اعلان تازه‌ای ندارید.</p>
      )}
      <button className="option" onClick={() => go("purchases")}>
        <History />
        سوابق پرداخت
        <ArrowLeft />
      </button>
    </>
  );
}
function App() {
  const prefs = usePrefs(),
    [user, update] = useState<Awaited<ReturnType<typeof summary>>>(guest),
    [page, set] = useState<Page>("home"),
    [mode, play] = useState<Mode | null>(groupMode ? "online" : null);
  const [assignment, assign] = useState<Assignment | undefined>();
  const pendingLogin = useRef<Page | null>(null);
  const check = useAssignments(
    !groupMode && !["shop", "purchases", "profile"].includes(page),
    (next) => {
      if (assignment?.gameId === next.gameId) return;
      start("online", next);
    },
  );
  const rev = useRef(0),
    dialog = useRef<HTMLDialogElement>(null);
  const refresh = useCallback(() => {
    const n = ++rev.current;
    summary()
      .then((u) => {
        if (n === rev.current) update(u);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (groupMode) return;
    refresh();
    const stop = watchRecovery();
    window.addEventListener("nard-wallet-refresh", refresh);
    window.addEventListener("online", refresh);
    return () => {
      stop?.();
      window.removeEventListener("nard-wallet-refresh", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [refresh]);
  function close() {
    if (history.state?.kf) history.back();
    else set("home");
  }
  function start(m: Mode, next?: Assignment) {
    assign(next);
    if (mode && page !== "home")
      history.replaceState(
        { kf: true, mode: m, assignment: next },
        "",
        "#/play",
      );
    else
      history[page === "home" && !mode ? "pushState" : "replaceState"](
        { kf: true, mode: m, assignment: next },
        "",
        "#/play",
      );
    set("home");
    play(m);
  }
  function go(p: Page) {
    if (p === "online") {
      start("online");
      return;
    }
    if (p === "home") {
      window.scrollTo(0, 0);
      return;
    }
    history[page === "home" ? "pushState" : "replaceState"](
      { kf: true, mode, page: p, assignment },
      "",
      "#/" + p,
    );
    set(p);
  }
  useEffect(() => {
    const pop = () => {
      pendingLogin.current = null;
      assign(history.state?.assignment);
      set(history.state?.page || "home");
      play(groupMode ? "online" : history.state?.mode || null);
    };
    if (history.state?.kf) pop();
    else if (["#/league", "#/tournament", "#/events"].includes(location.hash)) {
      const p = location.hash.slice(2) as Page;
      history.replaceState(null, "", location.pathname);
      go(p);
    }
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  useEffect(() => {
    if (page !== "profile") pendingLogin.current = null;
    if (dialog.current) dialog.current.scrollTop = 0;
    if (page !== "home") dialog.current?.showModal();
    else dialog.current?.close();
  }, [page]);
  return (
    <div className={prefs.motion ? "" : "quiet"}>
      {mode ? (
        <Suspense fallback={<div className="loading" />}>
          <Game
            key={assignment?.gameId || mode}
            assignment={assignment}
            {...prefs}
            mode={mode}
            settings={() => go("settings")}
            guide={() => go("guide")}
            back={() => {
              if (groupMode) return closeGroup();
              if (assignment) {
                const kind = assignment.kind;
                history.replaceState(
                  { kf: true, page: kind },
                  "",
                  "#/" + kind,
                );
                assign(undefined);
                play(null);
                set(kind);
              } else close();
              refresh();
            }}
          />
        </Suspense>
      ) : (
        <Lobby user={user} go={go} paused={page !== "home"} />
      )}
      <dialog
        data-events={page === "league" || page === "tournament"}
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        {page !== "home" && (
          <div key={page} className="sheet">
            <div className="sheetTop">
              <img src="./crown.svg" alt="" />
              <h1>{labels[page]}</h1>
              <button aria-label="بستن" onClick={close}>
                <X />
              </button>
            </div>
            {page === "events" ? (
              <Competitions go={go} />
            ) : page === "league" || page === "tournament" ? (
              <Suspense fallback={<p role="status">در حال بارگذاری…</p>}>
                {(() => {
                  const EventPage = page === "league" ? League : Tournament;
                  return (
                    <EventPage
                      login={() => {
                        pendingLogin.current = page;
                        go("profile");
                      }}
                      play={() => check.current()}
                      ranking={() => go("ranking")}
                    />
                  );
                })()}
              </Suspense>
            ) : page === "menu" ? (
              menu.map((p) => {
                const Icon = icons[p];
                return (
                  <button className="option" key={p} onClick={() => go(p)}>
                    <Icon />
                    {labels[p]}
                    <ChevronLeft />
                  </button>
                );
              })
            ) : page === "cpu" || page === "training" ? (
              (["easy", "medium", "hard"] as const).map((v, i) => (
                <button className="option" key={v} onClick={() => start(v)}>
                  <Bot />
                  {["آسان", "متوسط", "سخت"][i]}
                  <Play />
                </button>
              ))
            ) : page === "guide" ? (
              <Guide />
            ) : page === "settings" ? (
              (
                [
                  ["sound", "صدای بازی", Volume2],
                  ["haptic", "لرزش", Vibrate],
                  ["motion", "حرکت‌های تزئینی", Sparkles],
                ] as const
              ).map(([k, t, I]) => (
                <button
                  key={k}
                  className="option"
                  role="switch"
                  aria-checked={prefs[k]}
                  onClick={() => usePrefs.setState({ [k]: !prefs[k] })}
                >
                  <I />
                  {t}
                  <b>{prefs[k] ? "روشن" : "خاموش"}</b>
                </button>
              ))
            ) : page === "alerts" ? (
              <Alerts go={go} />
            ) : page === "online" ? null : (
              <Account
                page={page}
                go={go}
                refresh={() => {
                  refresh();
                  if (pendingLogin.current && accountEmail())
                    go(pendingLogin.current);
                }}
              />
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
