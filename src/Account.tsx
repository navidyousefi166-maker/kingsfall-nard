import { useEffect, useRef, useState } from "react";
import {
  Camera,
  ChevronLeft,
  Coins,
  Crown,
  Eye,
  EyeOff,
  History,
  LogOut,
  Receipt,
  RotateCw,
  Trophy,
  UserRound,
} from "lucide-react";
import {
  accountEmail,
  enterAccount,
  getAvatars,
  leaderboard,
  matchSessionKey,
  personalHistory,
  profileUsername,
  setAvatar,
  signOutAccount,
  tokenWallet,
} from "../network.js";
import { billing, hasMarket, products } from "./billing.js";
import "./Account.css";
export { watchRecovery } from "./billing.js";

type Page = "profile" | "shop" | "purchases" | "history" | "ranking";
type Props = { page: Page; go: (p: Page) => void; refresh: () => void };
type Player = { name: string; score: number; level: number; rank: number };
type Purchase = {
  paid_at: string;
  tokens: number;
  amount_toman: number | null;
};
type Match = {
  id: string;
  at: number;
  opponent: string;
  reason: string;
  win: boolean;
  mode: string;
};
type Profile = {
  name: string;
  avatar?: string;
  balance?: number;
  logged: boolean;
};
const fa = (n: number) => Number(n).toLocaleString("fa-IR");
const date = (d: string | number) =>
  new Date(d).toLocaleString("fa-IR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const message = (err: unknown) =>
  err instanceof Error && /[آ-ی]/.test(err.message)
    ? err.message
    : "ارتباط برقرار نشد. دوباره تلاش کنید.";
const avatarURL = (data?: string) =>
  data ? "data:image/jpeg;base64," + data : undefined;
const recoveryUrl =
  location.hostname === "appassets.androidplatform.net"
    ? "https://navidyousefi166-maker.github.io/kingsfall-nard/password-recovery.html"
    : "./password-recovery.html";

async function rankings() {
  const rows: Player[] = [];
  const data = await leaderboard();
  if (!Array.isArray(data)) throw Error("جدول در دسترس نیست.");
  for (const p of data) {
    const level = Number(p.league_level),
      quick = Number(p.quick_play_wins ?? 0),
      wins = Number(p.tournament_wins);
    const score = 20 * wins + quick + 50 * level;
    if (
      typeof p.username !== "string" ||
      level < 1 ||
      ![wins, quick, level, score].every(
        (x) => Number.isSafeInteger(x) && x >= 0,
      )
    )
      continue;
    const prev = rows[rows.length - 1];
    rows.push({
      name: p.username,
      score,
      level,
      rank: prev?.score === score ? prev.rank : rows.length + 1,
    });
  }
  return rows;
}

async function profile(): Promise<Profile> {
  const email = accountEmail();
  if (!email) return { name: "مهمان", logged: false };
  const [name, avatars, wallet] = await Promise.all([
    profileUsername().catch(() => null),
    getAvatars().catch(() => null),
    tokenWallet().catch(() => null),
  ]);
  if (accountEmail() !== email) throw Error("حساب کاربری تغییر کرد.");
  return {
    name: name || "",
    avatar: avatarURL(avatars?.self),
    balance: wallet?.balance,
    logged: true,
  };
}

export async function summary() {
  const [user, top] = await Promise.all([
    profile(),
    rankings().catch(() => []),
  ]);
  return { ...user, name: user.name || "بازیکن", rankings: top };
}

function localMatches(): Match[] {
  try {
    const values = JSON.parse(
      localStorage.getItem("kf-history:" + (matchSessionKey() || "guest")) ||
        "[]",
    );
    return Array.isArray(values)
      ? values.filter(
          (m) =>
            m &&
            typeof m.id === "string" &&
            Number.isFinite(m.at) &&
            typeof m.win === "boolean" &&
            typeof m.opponent === "string" &&
            typeof m.reason === "string",
        )
      : [];
  } catch {
    return [];
  }
}
async function matchHistory() {
  const local = localMatches();
  if (!accountEmail()) return local;
  const rows: {
    id: string;
    played_at: string;
    won: boolean;
    opponent: string | null;
  }[] = await personalHistory("history");
  const all = new Map(local.map((m) => [m.id, m]));
  for (const row of rows)
    all.set(row.id, {
      id: row.id,
      at: Date.parse(row.played_at),
      win: row.won,
      opponent: row.opponent || "حریف آنلاین",
      mode: "online",
      reason: all.get(row.id)?.reason || "آنلاین",
    });
  return [...all.values()].sort((a, b) => b.at - a.at);
}
async function compressAvatar(file: File) {
  if (
    !file ||
    !/^image\/(jpeg|png|webp|gif)$/.test(file.type) ||
    file.size > 15000000
  )
    throw Error("عکس معتبر کمتر از ۱۵ مگابایت انتخاب کن.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 192;
    canvas.height = 192;
    const ctx = canvas.getContext("2d");
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!ctx || !side) throw Error("عکس معتبر نیست.");
    ctx.fillStyle = "#eeeeee";
    ctx.fillRect(0, 0, 192, 192);
    ctx.drawImage(
      img,
      (img.naturalWidth - side) / 2,
      (img.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      192,
      192,
    );
    for (const q of [0.86, 0.72, 0.56, 0.4]) {
      const data = canvas.toDataURL("image/jpeg", q).split(",")[1];
      if (data && data.length <= 87384) return data;
    }
    throw Error("حجم عکس زیاد است.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
const billingTexts: Record<string, string> = {
  no_pending: "خرید تسویه‌نشده‌ای در بازار پیدا نشد.",
  disabled: "پرداخت هنوز فعال نشده است.",
  unavailable: "پرداخت فعلاً در دسترس نیست؛ دوباره تلاش کنید.",
  bazaar_unavailable:
    "ارتباط با بازار برقرار نشد. نصب و ورود به بازار را بررسی کنید.",
  pending: "در صورت پرداخت، خرید محفوظ است؛ با همان حساب دوباره تلاش کنید.",
  canceled: "خرید لغو شد.",
  credited: "خرید تأیید شد و موجودی به‌روزرسانی شد.",
  recovered: "خرید قبلی بازیابی شد. برای خرید جدید دوباره تأیید کنید.",
  busy: "درخواست دیگری در جریان است.",
  invalid: "درخواست نامعتبر است.",
};
function Login({ done }: { done: () => void }) {
  const [register, setRegister] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [visible, setVisible] = useState(false);
  return (
    <form
      className="ka-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const data = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        try {
          await enterAccount(
            String(data.get("email")),
            String(data.get("password")),
            register,
          );
          done();
        } catch (err) {
          setError(message(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Crown size={48} aria-hidden />
      <div className="ka-options">
        {["ورود", "ثبت‌نام"].map((title, i) => (
          <button
            type="button"
            key={title}
            aria-pressed={register === !!i}
            disabled={busy}
            onClick={() => {
              setRegister(!!i);
              setVisible(false);
              setError("");
            }}
          >
            {title}
          </button>
        ))}
      </div>
      <label>
        ایمیل
        <input
          type="email"
          name="email"
          autoComplete="email"
          dir="ltr"
          required
          maxLength={254}
          placeholder="name@example.com"
        />
      </label>
      <div className="ka-password">
        <label>
          رمز عبور
          <input
            key={String(register)}
            name="password"
            dir="ltr"
            type={visible ? "text" : "password"}
            required
            minLength={register ? 8 : 1}
            maxLength={register ? 72 : 256}
            autoComplete={register ? "new-password" : "current-password"}
          />
        </label>
        <button
          type="button"
          aria-label={visible ? "پنهان کردن رمز" : "نمایش رمز"}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {register ? (
        <small>حداقل ۸ نویسه و حداکثر ۷۲ بایت</small>
      ) : (
        <a href={recoveryUrl}>رمز عبور را فراموش کرده‌ام</a>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="ka-primary" disabled={busy}>
        {busy ? "در حال بررسی…" : register ? "ساخت حساب" : "ورود به حساب"}
      </button>
    </form>
  );
}

export default function Account(props: Props) {
  const [key, setKey] = useState(0);
  useEffect(() => {
    const changed = () => {
      setKey((n) => n + 1);
      props.refresh();
    };
    const update = (e: StorageEvent) => {
      if (!e.key || e.key === "kingsfall-nard-account") changed();
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [props.refresh]);
  return (
    <Panel
      {...props}
      key={props.page + key}
      refresh={() => {
        setKey((n) => n + 1);
        props.refresh();
      }}
    />
  );
}

function Panel({ page, go, refresh }: Props) {
  const email = accountEmail();
  const [user, setUser] = useState<Profile>(),
    [rank, setRank] = useState<Player[]>([]),
    [orders, setOrders] = useState<Purchase[]>([]),
    [games, setGames] = useState<Match[]>([]);
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [status, setStatus] = useState("");
  const [revision, reload] = useState(0),
    [choice, choose] = useState(products[0]);
  const file = useRef<HTMLInputElement>(null);
  const loginNeeded = !email && page !== "history" && page !== "ranking";
  useEffect(() => {
    let stale = false;
    const update = () => reload((n) => n + 1);
    async function load() {
      setLoading(true);
      setError("");
      try {
        if (page === "ranking") {
          const data = await rankings();
          if (!stale) setRank(data);
        } else if (page === "history") {
          const data = await matchHistory();
          if (!stale) setGames(data);
        } else if (page === "purchases" && email) {
          const data = await personalHistory(page);
          if (!stale) setOrders(data);
        } else if (email) {
          const data = await profile();
          if (!stale) {
            setUser(data);
            if (data.balance == null) setError("موجودی دریافت نشد.");
          }
        }
      } catch (err) {
        if (!stale) {
          setError(message(err));
          if (page === "history") setGames(localMatches());
        }
      } finally {
        if (!stale) setLoading(false);
      }
    }
    void load();
    window.addEventListener("nard-wallet-refresh", update);
    return () => {
      stale = true;
      window.removeEventListener("nard-wallet-refresh", update);
    };
  }, [page, email, revision]);
  async function perform(task: () => Promise<string>) {
    if (busy || email !== accountEmail()) return;
    setBusy(true);
    setStatus("");
    try {
      setStatus(await task());
    } catch (err) {
      setStatus(message(err));
    } finally {
      setBusy(false);
    }
  }
  async function upload(image: File | null) {
    const data = image ? await compressAvatar(image) : null;
    if (email !== accountEmail()) throw Error("حساب تغییر کرد.");
    await setAvatar(data);
    refresh();
    return "";
  }
  const navigation = (to: Page, title: string, icon: React.ReactNode) => (
    <button className="ka-link" onClick={() => go(to)}>
      {icon}
      {title}
      <ChevronLeft />
    </button>
  );
  return (
    <section className="k-account" dir="rtl">
      {loginNeeded ? (
        <>
          {page !== "profile" && (
            <p>برای دسترسی به این بخش وارد حساب خود شوید.</p>
          )}
          <Login
            done={() => {
              refresh();
              if (hasMarket()) void billing("recover");
            }}
          />
        </>
      ) : (
        <>
          {loading && <p role="status">در حال دریافت اطلاعات…</p>}
          {error && (
            <div role="alert">
              {error}
              <button onClick={() => reload((n) => n + 1)}>
                <RotateCw />
                تلاش دوباره
              </button>
            </div>
          )}
          {(page === "profile" || page === "shop") && (
            <>
              {page === "profile" && (
                <>
                  <input
                    ref={file}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    hidden
                    onChange={(e) => {
                      const image = e.target.files?.[0];
                      e.target.value = "";
                      if (image) void perform(() => upload(image));
                    }}
                  />
                  <button
                    className="ka-avatar"
                    aria-label="انتخاب عکس پروفایل"
                    disabled={busy || loading}
                    onClick={() => file.current?.click()}
                  >
                    {user?.avatar ? (
                      <img alt="" src={user.avatar} />
                    ) : (
                      <UserRound size={48} />
                    )}
                    <Camera />
                  </button>
                  {user?.avatar && (
                    <button
                      disabled={busy}
                      onClick={() => perform(() => upload(null))}
                    >
                      حذف عکس
                    </button>
                  )}
                  <bdi>{email}</bdi>
                  {user && (
                    <form
                      className="ka-rename"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const name = String(
                          new FormData(e.currentTarget).get("username"),
                        ).trim();
                        if (name)
                          void perform(async () => {
                            await profileUsername(name);
                            refresh();
                            return "";
                          });
                      }}
                    >
                      <input
                        name="username"
                        defaultValue={user.name}
                        dir="auto"
                        placeholder="نام کاربری"
                        aria-label="نام کاربری"
                        maxLength={24}
                        required
                        pattern=".*\S.*"
                      />
                      <button className="ka-primary" disabled={busy}>
                        ذخیره
                      </button>
                    </form>
                  )}
                </>
              )}
              <div className="ka-credit">
                <Coins />
                موجودی
                <b>{user?.balance == null ? "—" : fa(user.balance)} توکن</b>
              </div>
            </>
          )}
          {page === "profile" && (
            <>
              {navigation("shop", "فروشگاه توکن", <Coins />)}
              {navigation("purchases", "تاریخچه خرید", <Receipt />)}
              {navigation("history", "تاریخچه مسابقات", <History />)}
              {navigation("ranking", "رتبه‌بندی", <Trophy />)}
              <button
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    await signOutAccount();
                    refresh();
                    return "";
                  })
                }
              >
                <LogOut />
                خروج از حساب
              </button>
            </>
          )}
          {page === "shop" && (
            <>
              <div className="ka-options">
                {products.map((product) => (
                  <button
                    key={product.sku}
                    className="ka-pack"
                    aria-pressed={choice === product}
                    disabled={busy || !hasMarket()}
                    onClick={() => choose(product)}
                  >
                    <Coins size={36} />
                    <b>{fa(product.tokens)} توکن</b>
                    <small>{fa(product.toman)} تومان</small>
                  </button>
                ))}
              </div>
              {hasMarket() ? (
                <>
                  <button
                    className="ka-primary"
                    disabled={busy}
                    onClick={() =>
                      perform(
                        async () =>
                          billingTexts[await billing("buy", choice.sku)] ||
                          billingTexts.unavailable,
                      )
                    }
                  >
                    خرید {fa(choice.tokens)} توکن از بازار
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      perform(
                        async () =>
                          billingTexts[await billing("recover")] ||
                          billingTexts.unavailable,
                      )
                    }
                  >
                    بازیابی خریدهای قبلی
                  </button>
                </>
              ) : (
                <p>پرداخت فقط در نسخهٔ اندروید کافه‌بازار در دسترس است.</p>
              )}
              {navigation("purchases", "تاریخچه خرید", <Receipt />)}
            </>
          )}
          {(status || busy) && (
            <p role="status">{busy ? "در حال پردازش…" : status}</p>
          )}
          {page === "ranking" && (
            <>
              <div className="ka-row">
                <Trophy />
                <b>بازیکن</b>
                <span>سطح لیگ</span>
                <strong>امتیاز</strong>
              </div>
              {rank.map((p, i) => (
                <div className="ka-row" key={i}>
                  <em>{fa(p.rank)}</em>
                  <bdi>{p.name}</bdi>
                  <span>{fa(p.level)}</span>
                  <strong>{fa(p.score)}</strong>
                </div>
              ))}
              {!loading && !error && !rank.length && (
                <p>هنوز امتیازی ثبت نشده است.</p>
              )}
            </>
          )}
          {page === "history" && (
            <>
              <small>
                {!email || error
                  ? "بازی‌های این دستگاه"
                  : "۱۰۰ بازی اخیر آنلاین و بازی‌های این دستگاه"}
              </small>
              {games.map((g) => (
                <div className="ka-result" key={g.id}>
                  <div>
                    <bdi>{g.opponent}</bdi>
                    <small>{date(g.at)}</small>
                  </div>
                  <div>
                    <strong>{g.win ? "برد" : "باخت"}</strong>
                    <small>{g.reason}</small>
                  </div>
                </div>
              ))}
              {!loading && !games.length && (
                <p>بازی ثبت‌شده‌ای در این دستگاه پیدا نشد.</p>
              )}
            </>
          )}
          {page === "purchases" && (
            <>
              <small>۱۰۰ خرید تأییدشدهٔ اخیر کافه‌بازار</small>
              {orders.map((p, i) => (
                <div className="ka-result" key={i}>
                  <div>
                    {fa(p.tokens)} توکن<small>{date(p.paid_at)}</small>
                  </div>
                  <strong>
                    {p.amount_toman == null
                      ? "تأییدشده"
                      : fa(p.amount_toman) + " تومان"}
                  </strong>
                </div>
              ))}
              {!loading && !error && !orders.length && (
                <p>هنوز خریدی ثبت نشده است.</p>
              )}
              {navigation("shop", "فروشگاه توکن", <Coins />)}
            </>
          )}
        </>
      )}
    </section>
  );
}
