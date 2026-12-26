const origin = "https://bqgrtkziqvxxakeazoee.supabase.co";
const apikey = "sb_publishable_HAwCdx2OFGSLad6DyJDD8A_64JNem1r";
const guestKey = "kingsfall-nard-guest",
  accountKey = "kingsfall-nard-account";
let renewing;
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
async function auth(path, body, access) {
  const reply = await fetch(origin + "/auth/v1/" + path, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      apikey,
      "Content-Type": "application/json",
      ...(access ? { Authorization: "Bearer " + access } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await reply.json().catch(() => ({}));
  if (!reply.ok) {
    const e = new Error("درخواست انجام نشد.");
    e.code = data.error_code || data.code;
    e.status = reply.status;
    throw e;
  }
  return data;
}
function store(key, data, email) {
  if (!data.access_token || !data.refresh_token)
    throw Error("نشست ورود ایجاد نشد.");
  const session = {
    expires_at:
      data.expires_at || Math.floor(Date.now() / 1000) + data.expires_in,
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  };
  if (email) session.email = email;
  localStorage.setItem(key, JSON.stringify(session));
  return session;
}
export function accountEmail() {
  return read(accountKey)?.email || null;
}
async function token() {
  const account = read(accountKey),
    key = account ? accountKey : guestKey,
    saved = account || read(guestKey);
  if (saved?.access_token && saved.expires_at > Date.now() / 1000 + 60)
    return saved.access_token;
  try {
    const result = saved
      ? await auth("token?grant_type=refresh_token", {
          refresh_token: saved.refresh_token,
        })
      : await auth("signup", {});
    if (
      key === accountKey &&
      read(accountKey)?.refresh_token !== saved.refresh_token
    )
      throw Error("حساب تغییر کرده است.");
    return store(key, result, account?.email).access_token;
  } catch (e) {
    if (key === guestKey && saved && [400, 401].includes(e.status))
      localStorage.removeItem(guestKey);
    throw e;
  }
}
// Serialize anonymous account creation and session refresh across tabs on this origin.
function withLock(name, task) {
  return navigator.locks?.request
    ? navigator.locks.request(name, task)
    : task();
}
function gameToken() {
  if (!renewing)
    renewing = withLock("nard-auth-session", token).finally(() => {
      renewing = null;
    });
  return renewing;
}
function identity(access) {
  try {
    const part = access.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return (
      JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "="))).sub ||
      null
    );
  } catch {
    return null;
  }
}
const activePhase = (phase) => ["waiting", "roll", "move"].includes(phase);
function activeKey(access) {
  const id = identity(access);
  return id ? "nard-active-match:" + id : null;
}
function recordMatch(key, state) {
  if (!key || !state?.id) return;
  if (activePhase(state.phase))
    localStorage.setItem(key, JSON.stringify({ id: state.id }));
  else if (read(key)?.id === state.id) localStorage.removeItem(key);
}

export async function enterAccount(email, password, register = false) {
  email = email.trim().toLowerCase();
  if (
    register &&
    (password.length < 8 || new TextEncoder().encode(password).length > 72)
  )
    throw Error("رمز حساب جدید باید حداقل ۸ نویسه و حداکثر ۷۲ بایت باشد.");
  let result;
  try {
    result = await auth(register ? "signup" : "token?grant_type=password", {
      email,
      password,
    });
  } catch (e) {
    if (e.code === "email_not_confirmed")
      throw Error("لطفاً ایمیل خود را تأیید کنید.", { cause: e });
    if (e.code === "invalid_credentials")
      throw Error("ایمیل یا رمز عبور صحیح نیست.", { cause: e });
    if (e.code === "weak_password")
      throw Error("رمز عبور قوی‌تری انتخاب کنید.", { cause: e });
    if (e.status === 429)
      throw Error("تعداد درخواست‌ها زیاد است. کمی بعد تلاش کنید.", {
        cause: e,
      });
    throw Error(
      register
        ? "ثبت‌نام انجام نشد. ایمیل را بررسی کنید."
        : "ورود انجام نشد. دوباره تلاش کنید.",
      { cause: e },
    );
  }
  if (register && !result.access_token)
    throw Error("ایمیل خود را برای تأیید حساب بررسی کنید یا وارد شوید.");
  if (
    !result.access_token ||
    !result.user?.email ||
    result.user.is_anonymous ||
    result.user.email.toLowerCase() !== email
  )
    throw Error("ورود کامل نشد.");
  store(accountKey, result, result.user.email);
  return result.user.email;
}
export async function signOutAccount() {
  const saved = read(accountKey);
  if (!saved) return;
  try {
    const access = await gameToken();
    await auth("logout?scope=local", {}, access);
  } catch {
    /* Local sign-out must still complete offline. */
  }
  if (read(accountKey)?.email === saved.email)
    localStorage.removeItem(accountKey);
}
async function rpcGame(access, action, params) {
  const cancel = action === "cancel",
    turn = action === "turn";
  const result = await fetch(
    origin +
      "/rest/v1/rpc/" +
      (cancel ? "nard_cancel_search" : turn ? "nard_play_turn" : "nard_play"),
    {
      method: "POST",
      signal: AbortSignal.timeout(9000),
      headers: {
        apikey,
        Authorization: "Bearer " + access,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        cancel
          ? { game_id: params.game_id }
          : turn
            ? params
            : { action, ...params },
      ),
    },
  );
  if (!result.ok) {
    const error = Error("درخواست ثبت نشد. وضعیت بازی دوباره بررسی می‌شود.");
    error.status = result.status;
    throw error;
  }
  return result.json();
}
export async function requestGame(action, params = {}) {
  // Do not create a guest just because a stale board link was opened.
  if (action !== "join" && !read(accountKey) && !read(guestKey))
    throw Error("ابتدا از صفحه خانه وارد بازی شو.");
  const access = await gameToken(),
    key = activeKey(access);
  return withLock("nard-match:" + (identity(access) || "local"), async () => {
    if (action === "join" && key) {
      const active = read(key);
      if (active?.id) {
        // Always verify against the server; never trust a local flag as game authority.
        const current = await rpcGame(access, "status", { game_id: active.id });
        recordMatch(key, current);
        if (activePhase(current.phase)) return { ...current, resumed: true };
        if (
          current.id !== active.id ||
          !["done", "left", "cancelled", "canceled"].includes(current.phase)
        )
          throw Error("وضعیت بازی قبلی هنوز مشخص نشده است.");
      }
    }
    const state = await rpcGame(access, action, params);
    recordMatch(key, state);
    return state;
  });
}

async function avatarRPC(name, params) {
  if (!read(accountKey) && !read(guestKey)) throw Error("ابتدا وارد حساب شو.");
  const access = await gameToken();
  const response = await fetch(origin + "/rest/v1/rpc/" + name, {
    method: "POST",
    signal: AbortSignal.timeout(9000),
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });
  if (!response.ok) throw Error("دریافت یا ذخیره عکس انجام نشد.");
  return response.json();
}
/** @param {string|null} [gameId] */
export async function getAvatars(gameId = null) {
  return avatarRPC("nard_get_avatars", { game_id: gameId });
}
export async function setAvatar(image) {
  if (!accountEmail()) throw Error("برای عکس پروفایل با ایمیل وارد شو.");
  return avatarRPC("nard_set_avatar", { image_base64: image });
}

export async function requestRematch(gameId, action = "status") {
  if (!read(accountKey) && !read(guestKey)) throw Error("Sign in required");
  const access = await gameToken(),
    key = activeKey(access);
  return withLock("nard-match:" + (identity(access) || "local"), async () => {
    const response = await fetch(origin + "/rest/v1/rpc/nard_rematch", {
      method: "POST",
      signal: AbortSignal.timeout(9000),
      headers: {
        apikey,
        Authorization: "Bearer " + access,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ game_id: gameId, action }),
    });
    if (!response.ok) throw Error("Rematch unavailable");
    const result = await response.json();
    if (result.state === "matched" && result.id && key)
      localStorage.setItem(key, JSON.stringify({ id: result.id }));
    return result;
  });
}

export async function matchChat(gameId, afterId = 0, message = null) {
  if (!read(accountKey) && !read(guestKey)) throw Error("Sign in required");
  const access = await gameToken();
  const response = await fetch(origin + "/rest/v1/rpc/nard_match_chat", {
    method: "POST",
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ game_id: gameId, after_id: afterId, message }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("Chat unavailable");
  return response.json();
}

export async function voiceSignal(
  gameId,
  action,
  sessionId = null,
  epoch = null,
  description = null,
) {
  if (!read(accountKey) && !read(guestKey)) throw Error("Sign in required");
  const access = await gameToken();
  const response = await fetch(origin + "/rest/v1/rpc/nard_voice_signal", {
    method: "POST",
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      game_id: gameId,
      action,
      session_id: sessionId,
      epoch,
      description,
    }),
    signal: AbortSignal.timeout(6000),
    keepalive: action === "leave",
  });
  if (!response.ok) throw Error("Voice unavailable");
  return response.json();
}

export async function tournamentRequest(action = "status") {
  if (!accountEmail()) throw Error("ابتدا با ایمیل وارد حساب شو.");
  const access = await gameToken();
  const response = await fetch(origin + "/rest/v1/rpc/nard_tournament", {
    method: "POST",
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok)
    throw Error("درخواست انجام نشد. اگر بازی فعالی داری ابتدا آن را تمام کن.");
  return response.json();
}

export async function tournamentSchedule() {
  const res = await fetch(origin + "/rest/v1/rpc/nard_tournament_schedule", {
    method: "POST",
    headers: { apikey, "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Error("Schedule unavailable");
  return res.json();
}

/** @param {string|null} [newName] */
export async function profileUsername(newName = null) {
  if (!accountEmail()) throw Error("ابتدا وارد حساب شو.");
  const access = await gameToken();
  const response = await fetch(origin + "/rest/v1/rpc/nard_profile_username", {
    method: "POST",
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ new_name: newName }),
    signal: AbortSignal.timeout(8000),
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(
      data.code === "23505"
        ? "این نام کاربری قبلاً انتخاب شده است."
        : data.code === "P0006"
          ? "نام کاربری نباید شامل کلمات رکیک باشد."
          : data.code === "22023"
            ? "نام کاربری باید بین ۱ تا ۲۴ کاراکتر باشد."
            : "دریافت یا ذخیره نام کاربری انجام نشد.",
    );
  return data.username;
}

export async function tokenWallet() {
  const access = await gameToken();
  const r = await fetch(origin + "/rest/v1/rpc/nard_token_wallet", {
    method: "POST",
    signal: AbortSignal.timeout(9000),
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: "{}",
    cache: "no-store",
  });
  if (!r.ok) throw Error("دریافت موجودی ناموفق بود.");
  return r.json();
}

export async function leaderboard() {
  const r = await fetch(origin + "/rest/v1/rpc/nard_league_leaderboard", {
    method: "POST",
    headers: { apikey, "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw Error("دریافت جدول ناموفق بود.");
  return r.json();
}

function listenPrivateRevisions(channel, validId, onRevision, onConnection) {
  // Supabase Realtime protocol v1: only subscribe to private revision notifications.
  // Receive server-committed snapshots; never send board state or moves from the client.
  const topic = "realtime:" + channel;
  let ws = null,
    stopped = false,
    paused = false,
    opening = false,
    joined = false,
    generation = 0;
  let ref = 0,
    joinRef = null,
    heartbeatRef = null,
    access = null,
    account = null;
  let reconnectTimer = null,
    joinTimer = null,
    heartbeatTimer = null,
    backoff = 800;

  function connected(value) {
    if (joined === value) return;
    joined = value;
    onConnection(value);
  }
  function send(event, payload, channel = topic) {
    if (!ws || ws.readyState !== 1) throw Error("Realtime disconnected");
    const id = String(++ref);
    if (event === "phx_join") joinRef = id;
    ws.send(
      JSON.stringify({
        topic: channel,
        event,
        payload,
        ref: id,
        join_ref: channel === "phoenix" ? null : joinRef,
      }),
    );
    return id;
  }
  function disconnect(retry = true) {
    ++generation;
    opening = false;
    clearTimeout(joinTimer);
    clearTimeout(reconnectTimer);
    clearInterval(heartbeatTimer);
    joinTimer = reconnectTimer = heartbeatTimer = null;
    heartbeatRef = null;
    const old = ws;
    ws = null;
    access = null;
    account = null;
    joinRef = null;
    if (old) {
      old.onopen = old.onmessage = old.onerror = old.onclose = null;
      try {
        old.close();
      } catch {
        /* Socket is already closed. */
      }
    }
    connected(false);
    if (retry && !stopped && !paused && validId) {
      reconnectTimer = setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, 12000);
    }
  }
  async function heartbeat(socket, run) {
    if (ws !== socket || generation !== run || !joined) return;
    try {
      if (heartbeatRef !== null) throw Error("Realtime heartbeat missed");
      heartbeatRef = send("heartbeat", {}, "phoenix");
      if (!read(accountKey) && !read(guestKey)) throw Error("Session ended");
      const current = await gameToken();
      if (ws !== socket || generation !== run) return;
      if (identity(current) !== account) throw Error("Account changed");
      if (current !== access) {
        send("access_token", { access_token: current });
        access = current;
      }
    } catch {
      if (ws === socket && generation === run) disconnect();
    }
  }
  async function connect() {
    if (stopped || paused || !validId || ws || opening) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
    if (navigator.onLine === false) return;
    opening = true;
    const run = ++generation;
    try {
      if (!read(accountKey) && !read(guestKey)) throw Error("Sign in required");
      const current = await gameToken();
      if (run !== generation || stopped || paused) return;
      access = current;
      account = identity(current);
      if (!account) throw Error("Invalid session");
      const url =
        origin.replace(/^https:/, "wss:") +
        "/realtime/v1/websocket?apikey=" +
        encodeURIComponent(apikey) +
        "&vsn=1.0.0";
      const socket = new WebSocket(url);
      ws = socket;
      opening = false;
      joinTimer = setTimeout(() => {
        if (ws === socket) disconnect();
      }, 10000);
      socket.onopen = () => {
        if (ws !== socket) return;
        try {
          send("phx_join", {
            config: {
              private: true,
              broadcast: { ack: false, self: false },
              presence: { enabled: false },
              postgres_changes: [],
            },
            access_token: access,
          });
        } catch {
          disconnect();
        }
      };
      socket.onmessage = (message) => {
        if (ws !== socket) return;
        let msg;
        try {
          msg = JSON.parse(message.data);
        } catch {
          return;
        }
        if (
          msg.topic === "phoenix" &&
          msg.event === "phx_reply" &&
          msg.ref === heartbeatRef
        ) {
          if (msg.payload?.status !== "ok") {
            disconnect();
            return;
          }
          heartbeatRef = null;
          return;
        }
        if (msg.topic !== topic) return;
        if (
          msg.event === "phx_close" ||
          msg.event === "phx_error" ||
          (msg.event === "system" && msg.payload?.status === "error")
        ) {
          disconnect();
          return;
        }
        if (msg.event === "phx_reply" && msg.ref === joinRef) {
          if (msg.payload?.status !== "ok") {
            disconnect();
            return;
          }
          if (joined) return;
          clearTimeout(joinTimer);
          joinTimer = null;
          backoff = 800;
          connected(true);
          heartbeatTimer = setInterval(
            () => void heartbeat(socket, run),
            20000,
          );
          return;
        }
        if (
          joined &&
          msg.event === "broadcast" &&
          msg.payload?.event === "revision"
        ) {
          const version = msg.payload.payload?.version;
          onRevision(
            Number.isSafeInteger(version) ? version : null,
            msg.payload.payload?.state ?? null,
          );
        }
      };
      socket.onerror = socket.onclose = () => {
        if (ws === socket) disconnect();
      };
    } catch {
      if (run === generation) disconnect();
    }
  }
  const subscription = {
    pause() {
      paused = true;
      disconnect(false);
    },
    resume() {
      if (stopped) return;
      paused = false;
      if (!ws && !opening) {
        clearTimeout(reconnectTimer);
        backoff = 800;
        void connect();
      }
    },
    close() {
      stopped = true;
      disconnect(false);
    },
  };
  void connect();
  return subscription;
}

const validRevisionId = (id) =>
  typeof id === "string" &&
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export function listenMatchRevisions(gameId, onRevision, onConnection) {
  return listenPrivateRevisions(
    "nard:game:" + gameId,
    validRevisionId(gameId),
    onRevision,
    onConnection,
  );
}
export function listenLeagueRevisions(onRevision, onConnection) {
  const id = accountEmail() ? matchSessionKey() : null;
  return listenPrivateRevisions(
    "nard:league-user:" + id,
    validRevisionId(id),
    onRevision,
    onConnection,
  );
}

// Recovery uses the Auth service only; recovery sessions never replace a player's local account.
export async function requestPasswordRecovery(email) {
  const redirect =
    "https://navidyousefi166-maker.github.io/kingsfall-nard/password-recovery.html";
  return auth("recover?redirect_to=" + encodeURIComponent(redirect), {
    email: email.trim().toLowerCase(),
  });
}
export async function changeRecoveredPassword(access, password) {
  const reply = await fetch(origin + "/auth/v1/user", {
    method: "PUT",
    signal: AbortSignal.timeout(10000),
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password }),
  });
  if (!reply.ok) {
    const e = Error("تغییر رمز انجام نشد.");
    e.status = reply.status;
    throw e;
  }
  try {
    await auth("logout?scope=global", {}, access);
  } catch {
    /* Password change already succeeded. */
  }
}

export async function isNardAdmin() {
  if (!accountEmail()) return false;
  const access = await gameToken();
  const r = await fetch(origin + "/rest/v1/rpc/nard_is_admin", {
    method: "POST",
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: "{}",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  return r.ok && (await r.json()) === true;
}

/** @param {number|null} [bestOf] */
export async function adminTournament(bestOf = null) {
  if (!accountEmail()) throw Error("ورود لازم است.");
  const access = await gameToken();
  const r = await fetch(origin + "/rest/v1/rpc/nard_admin_tournament", {
    method: "POST",
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_best_of: bestOf }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw Error("دسترسی یا ذخیره تنظیمات ناموفق بود.");
  return r.json();
}

export async function leagueRequest(action) {
  const access = await gameToken();
  const response = await fetch(origin + "/rest/v1/rpc/nard_league", {
    method: "POST",
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("ارتباط با لیگ برقرار نشد.");
  return response.json();
}

export function matchSessionKey() {
  const session = read(accountKey) || read(guestKey);
  return session?.access_token ? identity(session.access_token) : null;
}
export async function matchRoute() {
  if (!matchSessionKey()) return {};
  const access = await gameToken();
  const response = await fetch(origin + "/rest/v1/rpc/nard_match_route", {
    method: "POST",
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: "{}",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("Match route unavailable");
  return response.json();
}

/** Billing never creates a guest or refreshes a session belonging to a different account. */
export async function registeredBillingSession() {
  const email = accountEmail();
  if (!email) throw Error("Registered account required");
  const access = await gameToken();
  if (
    accountEmail() !== email ||
    !identity(access) ||
    read(accountKey)?.access_token !== access
  )
    throw Error("Account changed");
  return access;
}

export async function personalHistory(section) {
  const endpoint =
    section === "purchases" ? "nard_my_purchases" : "nard_my_matches";
  const access = await registeredBillingSession();
  const result = await fetch(origin + "/rest/v1/rpc/" + endpoint, {
    method: "POST",
    headers: {
      apikey,
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(9000),
    body: "{}",
    cache: "no-store",
  });
  if (!result.ok)
    throw Error(
      result.status === 404
        ? "سرویس سوابق هنوز فعال نشده است."
        : "دریافت سوابق انجام نشد.",
    );
  return result.json();
}
