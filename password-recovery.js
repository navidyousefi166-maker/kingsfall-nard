import { requestPasswordRecovery, changeRecoveredPassword } from "./network.js";
const $ = (id) => document.getElementById(id);
const request = $("request-form"),
  reset = $("reset-form"),
  status = $("recovery-status");
const hash = new URLSearchParams(location.hash.slice(1)),
  query = new URLSearchParams(location.search);
let access = hash.get("type") === "recovery" ? hash.get("access_token") : null;
const failed = hash.has("error") || query.has("error");
if (location.hash || location.search)
  history.replaceState(null, "", location.pathname);
let busy = false;
function setBusy(form, state) {
  busy = state;
  for (const el of form.elements) el.disabled = state;
}
if (access) {
  request.hidden = true;
  reset.hidden = false;
  $("recovery-title").textContent = "تعیین رمز عبور جدید";
} else if (failed) {
  status.textContent =
    "لینک بازیابی نامعتبر یا منقضی شده است. دوباره درخواست بده.";
}
request.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy) return;
  setBusy(request, true);
  status.textContent = "در حال ارسال درخواست…";
  try {
    await requestPasswordRecovery($("recovery-email").value);
    status.textContent =
      "اگر این ایمیل به حسابی تعلق داشته باشد، لینک بازیابی ارسال می‌شود. صندوق ورودی و هرزنامه را بررسی کن.";
  } catch (err) {
    status.textContent =
      err.status === 429
        ? "لطفاً کمی بعد دوباره تلاش کن."
        : "ارسال درخواست انجام نشد. کمی بعد دوباره امتحان کن.";
  } finally {
    setBusy(request, false);
  }
});
reset.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy || !access) return;
  const password = $("new-password").value;
  if (password !== $("repeat-password").value) {
    status.textContent = "دو رمز عبور یکسان نیستند.";
    return;
  }
  if (new TextEncoder().encode(password).length > 72) {
    status.textContent = "رمز عبور بیش از حد طولانی است.";
    return;
  }
  setBusy(reset, true);
  status.textContent = "در حال ذخیره رمز جدید…";
  try {
    await changeRecoveredPassword(access, password);
    access = null;
    reset.hidden = true;
    $("new-password").value = "";
    $("repeat-password").value = "";
    status.textContent = "رمز عبور تغییر کرد. حالا با رمز جدید وارد حساب شو.";
  } catch (err) {
    if ([401, 403].includes(err.status)) {
      access = null;
      reset.hidden = true;
      request.hidden = false;
      status.textContent = "لینک بازیابی منقضی شده است. دوباره درخواست بده.";
    } else
      status.textContent =
        "تغییر رمز انجام نشد. رمز قوی‌تری انتخاب کن یا دوباره تلاش کن.";
  } finally {
    setBusy(reset, false);
  }
});
