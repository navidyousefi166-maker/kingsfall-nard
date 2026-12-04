import {accountEmail, leagueRequest, listenLeagueRevisions} from './network.js?v=20261204-league-live';
import {routeMatch} from './tournament-watch.js?v=20261204-route';

const page = document.querySelector('#league');
const join = document.querySelector('#join');
const info = document.querySelector('#info');
const fa = n => Number(n).toLocaleString('fa-IR');
const date = new Intl.DateTimeFormat('fa-IR', {timeZone:'Asia/Tehran', weekday:'long', month:'long', day:'numeric'});
let busy = false;
let joining = false;
let pendingJoinEmail = null;
let previous = '';
let dirty = false;
let subscription = null;
let subscribedEmail = null;
let retryTimer = null;
let retryDelay = 1000;

function element(tag, value) {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
}

function renderGroup(games) {
  const section = document.querySelector('#group-schedule');
  const root = document.querySelector('#group-fixtures');
  const opened = new Map([...root.querySelectorAll('details')].map(d=>[d.dataset.night,d.open]));
  section.hidden = !games.length;
  const nights = new Map();
  for (const f of games) {
    if (!nights.has(f.night)) nights.set(f.night, []);
    nights.get(f.night).push(f);
  }
  const nextNight = games.find(f=>f.state!=='done')?.night;
  root.replaceChildren(...[...nights].map(([night, matches])=>{
    const block = document.createElement('details');
    block.className = 'night-block';
    block.dataset.night = String(night);
    block.open = opened.get(String(night)) ?? (night===nextNight || matches.every(f=>f.state==='done'));
    block.append(element('summary','شب '+fa(night)+' · '+date.format(new Date(matches[0].at))+' · ۲۲:۰۰'));
    for (const f of matches) {
      const row = document.createElement('div');
      row.className = 'night-match'+(f.mine?' mine':'');
      const a = element('span',f.player1);
      const b = element('span',f.player2);
      a.className = 'player'+(f.winner===1?' winner':'');
      b.className = 'player'+(f.winner===2?' winner':'');
      if(f.winner===1)a.append(element('span',' ✓'));
      if(f.winner===2)b.append(element('span',' ✓'));
      const score = element('span',f.state==='scheduled'?'–':f.score.map(fa).join(' : '));
      score.className='score';
      const status = element('small',({scheduled:'برگزار نشده',pending:'در انتظار شروع دست',playing:'در حال بازی',done:f.winner?'پایان یافت':'بدون برنده'})[f.state]||'');
      status.className='state';
      score.append(status);
      row.append(a,score,b);
      block.append(row);
    }
    return block;
  }));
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
  renderGroup(data.group_fixtures || []);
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

async function refresh() {
  if (document.hidden) return;
  if (busy) { dirty = true; return; }
  dirty = false;
  clearTimeout(retryTimer);
  busy = true;
  const email = accountEmail();
  joining = !!email && pendingJoinEmail === email;
  pendingJoinEmail = null;
  const action = joining ? 'join' : (page ? 'status' : 'watch');
  try {
    if (!email) {
      if (page) {
        previous = '';
        for (const id of ['join','group','schedule','group-schedule']) document.getElementById(id).hidden = true;
        document.querySelector('#level').textContent = '';
        info.textContent = 'برای ثبت‌نام، از صفحهٔ خانه وارد حساب ایمیلی خودت شو.';
      }
      return;
    }
    const data = await leagueRequest(action);
    if (email !== accountEmail()) return;
    const game = data.game || data.fixtures?.find(f => f.game)?.game;
    if (game && await routeMatch()) return;
    if (page) render(data);
    retryDelay = 1000;
  } catch {
    if (page) info.textContent = joining ? 'ثبت‌نام تأیید نشد؛ وضعیت دوباره بررسی می‌شود.' : 'دریافت اطلاعات لیگ ناموفق بود. در حال تلاش دوباره…';
    if (!document.hidden && accountEmail()) {
      retryTimer = setTimeout(()=>void refresh(),retryDelay);
      retryDelay = Math.min(retryDelay*2,30000);
    }
  } finally {
    busy = false;
    joining = false;
    if (!document.hidden && (dirty || (pendingJoinEmail && pendingJoinEmail === accountEmail()))) void refresh();
  }
}

if (page) join.addEventListener('click', () => {
  const email = accountEmail();
  if (!email || joining || pendingJoinEmail === email || join.hidden) return;
  pendingJoinEmail = email;
  void refresh();
});
function wake(){
 if(document.hidden){subscription?.pause();clearTimeout(retryTimer);return;}
 const email=accountEmail();
 if(email!==subscribedEmail){
   subscription?.close();subscription=null;subscribedEmail=email;
   if(email)subscription=listenLeagueRevisions(()=>void refresh(),connected=>{if(connected)void refresh()});
 }else subscription?.resume();
 void refresh();
}
document.addEventListener('visibilitychange',wake);
addEventListener('pageshow',e=>{if(e.persisted)wake()});
addEventListener('pagehide',()=>{subscription?.pause();clearTimeout(retryTimer)});
addEventListener('online',wake);
addEventListener('storage',e=>{if(e.key==='kingsfall-nard-account'&&accountEmail()!==subscribedEmail)wake()});
wake();
