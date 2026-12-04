import {accountEmail, leagueRequest} from './network.js?v=league1';

const page = document.querySelector('#league');
const join = document.querySelector('#join');
const info = document.querySelector('#info');
const fa = n => Number(n).toLocaleString('fa-IR');
const date = new Intl.DateTimeFormat('fa-IR', {timeZone:'Asia/Tehran', weekday:'long', month:'long', day:'numeric'});
let busy = false;
let timer;
let previous = '';
let delay = 5000;

function element(tag, value) {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
}

function render(data) {
  join.hidden = !['new', 'finished'].includes(data.state);
  join.textContent = data.state === 'finished' ? 'ثبت‌نام در فصل بعد' : 'ثبت‌نام در لیگ';
  document.querySelector('#level').textContent = 'لول لیگ ' + fa(data.level);
  const rows = data.rows || [];
  info.textContent = {new:'برای ورود به یک گروه هم‌سطح ثبت‌نام کن.', waiting:fa(rows.length) + ' از ۸ نفر ثبت‌نام کرده‌اند.', running:'لیگ در جریان است.', finished:'لیگ تمام شد. لول‌ها به‌روز شدند.'}[data.state];
  const signature = JSON.stringify(data);
  if (signature === previous) return;
  previous = signature;
  document.querySelector('#group').hidden = !rows.length;
  document.querySelector('tbody').replaceChildren(...rows.map(p => {
    const row = document.createElement('tr');
    if (p.me) row.className = 'mine';
    row.append(...[fa(p.place),p.name,fa(p.level),fa(p.points),fa(p.diff)].map(v => element('td',v)));
    return row;
  }));
  const games = data.fixtures || [];
  document.querySelector('#schedule').hidden = !games.length;
  document.querySelector('#fixtures').replaceChildren(...games.map(f => {
    const line = document.createElement('div');
    line.className = 'fixture';
    const opponent = element('strong', f.opponent);
    opponent.append(element('small', date.format(new Date(f.at)) + ' · ۲۲:۰۰'));
    const result = f.done ? {win:'برد',loss:'باخت',none:'بدون امتیاز'}[f.result] : 'شب ' + fa(f.night);
    line.append(opponent,element('span',result + ' · ' + f.score.map(fa).join(' – ')));
    return line;
  }));
}

async function refresh(action) {
  if (busy || document.hidden) return;
  clearTimeout(timer);
  busy = true;
  if (join) join.disabled = true;
  const email = accountEmail();
  try {
    if (!email) {
      if (page) {
        previous = '';
        for (const id of ['join','group','schedule']) document.getElementById(id).hidden = true;
        document.querySelector('#level').textContent = '';
        info.textContent = 'برای ثبت‌نام، از صفحهٔ خانه وارد حساب ایمیلی خودت شو.';
      }
      return;
    }
    const data = await leagueRequest(action || (page ? 'status' : 'watch'));
    if (email !== accountEmail()) return;
    const game = data.game || data.fixtures?.find(f => f.game)?.game;
    if (game && new URLSearchParams(location.search).get('match') !== game) {
      location.replace('board.html?online&league=1&match=' + encodeURIComponent(game));
      return;
    }
    if (page) render(data);
    delay = data.state === 'new' && !page ? 30000 : 5000;
  } catch {
    if (page) info.textContent = 'دریافت اطلاعات لیگ ناموفق بود. در حال تلاش دوباره…';
    delay = Math.min(delay * 2, 30000);
  } finally {
    busy = false;
    if (join) join.disabled = false;
    timer = setTimeout(() => refresh(), delay);
  }
}

if (page) join.addEventListener('click', () => refresh('join'));
document.addEventListener('visibilitychange', () => refresh());
addEventListener('pageshow', () => refresh());
refresh();
