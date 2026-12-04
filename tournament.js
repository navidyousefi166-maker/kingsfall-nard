import {accountEmail,tournamentRequest} from './network.js';
const $=id=>document.getElementById(id);
let state=null,polling=false,pending=false,revision=0,noticeUntil=0,anchor=0,server=0,signature='';
const fa=n=>Number(n).toLocaleString('fa-IR');
const POLL_BASE=2000,POLL_MAX=30000;
let pollDelay=POLL_BASE,pollDue=0,pollTimer=null;
function schedulePoll(delay=pollDelay){
 clearTimeout(pollTimer);pollTimer=null;pollDue=performance.now()+delay;
 if(!document.hidden)pollTimer=setTimeout(()=>void refresh(),delay);
}
function wakePoll(){
 clearTimeout(pollTimer);pollTimer=null;
 if(document.hidden||polling||pending)return;
 const remaining=Math.max(0,pollDue-performance.now());
 if(pollDelay>POLL_BASE&&remaining>0)schedulePoll(remaining);
 else void refresh();
}
const playerName=(s,p)=>s.usernames?.[String(p)]||'بازیکن '+fa(p);
import {routeMatch} from './tournament-watch.js?v=20261204-route';
function enter(){void routeMatch().catch(()=>{})}
function clock(){if(!state)return;const value=state.phase==='open'?state.starts_at:state.match_phase==='ready'?state.deadline:state.next_start;const left=Math.max(0,Math.ceil((Date.parse(value)-server-(performance.now()-anchor))/1000));$('t-clock').textContent=value&&Number.isFinite(left)?[Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(n=>String(n).padStart(2,'0')).join(':'):'--:--:--'}
function bracket(s){
 const key=JSON.stringify([s.matches,s.me,s.total_rounds,s.usernames]);if(key===signature)return;signature=key;
 const root=$('t-bracket'),scroll=root.parentElement,oldLeft=scroll.scrollLeft,oldTop=scroll.scrollTop;root.replaceChildren();
 const map=new Map(s.matches.map(m=>[m.round+':'+m.slot,m]));
 const first=2**Math.max(0,s.total_rounds-1),base=132,height=104;
 let focus=null;
 for(let r=1;r<=s.total_rounds;r++){
 const col=document.createElement('section');col.className='bracket-round'+(r===s.total_rounds?' final':'');
 const title=document.createElement('h3');title.textContent=r===s.total_rounds?'🏆 فینال':r===s.total_rounds-1?'نیمه‌نهایی':r===s.total_rounds-2?'یک‌چهارم نهایی':'مرحله '+fa(r);
 const sub=document.createElement('small');sub.textContent=r===s.total_rounds?'GRAND FINAL':'ROUND '+r;title.append(sub);
 const area=document.createElement('div');area.className='bracket-matches';area.style.height=(first*base)+'px';
 const step=base*2**(r-1);
 for(let i=1;i<=first/2**(r-1);i++){
 const m=map.get(r+':'+i)||{phase:'pending'};const card=document.createElement('div');card.className='bracket-match '+m.phase+(r===s.total_rounds?' final':'');
 const mine=s.me!=null&&(m.p1===s.me||m.p2===s.me);
 if(mine){card.classList.add('my-match');focus=card}
 card.style.top=((i-.5)*step-height/2)+'px';
 for(const p of [m.p1,m.p2]){
  const row=document.createElement('div');row.className='participant';
  const token=document.createElement('span');token.className='player-token';token.textContent=p==null?'–':fa(p);
  const label=document.createElement('span');label.className='player-name';label.textContent=p==null?(m.phase==='pending'?'در انتظار حریف':'بدون بازیکن'):playerName(s,p)+(p===s.me?' (شما)':'');label.dir='auto';label.title=label.textContent;
  const mark=document.createElement('span');mark.className='player-mark';
  if(p==null)row.classList.add('empty');
  else{if(p===s.me)row.classList.add('me');if(m.phase==='done'){const win=p===m.winner;row.classList.add(win?'winner':'loser');mark.textContent=win?'✓':'×'}}
  row.append(token,label,mark);card.append(row);
 }
 const meta=document.createElement('div');meta.className='match-meta';meta.textContent=({pending:'در انتظار تعیین حریف',ready:'در انتظار تشکیل مسابقه',playing:'در حال بازی',done:m.winner==null?'بدون برنده':m.p1==null||m.p2==null?'صعود بدون مسابقه':'پایان یافت'})[m.phase]||'';if(m.p1!=null&&m.p2!=null)meta.textContent+=' · '+fa(m.wins1||0)+'–'+fa(m.wins2||0);card.append(meta);
 if(r>1){const line=document.createElement('i');line.className='incoming'+(m.p1!=null&&m.p2!=null?' advanced':'');card.append(line)}
 if(r<s.total_rounds){const line=document.createElement('i');line.className='line '+(i%2?'upper':'lower')+(m.phase==='done'&&m.winner!=null?' advanced':'');line.style.height=(step/2)+'px';card.append(line)}
 area.append(card);
 }col.append(title,area);root.append(col);
 }
 scroll.scrollLeft=oldLeft;scroll.scrollTop=oldTop;
 $('t-focus').hidden=!focus;
 $('t-focus').onclick=()=>{if(!focus)return;const a=focus.getBoundingClientRect(),b=scroll.getBoundingClientRect();scroll.scrollTo({left:scroll.scrollLeft+a.left-b.left-(scroll.clientWidth-a.width)/2,top:scroll.scrollTop+a.top-b.top-(scroll.clientHeight-a.height)/2,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})};
}
function render(s){
 $('t-description').textContent='هر ۸ ساعت یک دوره · '+(s.best_of>1?'Best of '+s.best_of:'تک‌حذفی معمولی')+' · ثبت‌نام رایگان';state=s;server=Date.parse(s.server_now);anchor=performance.now();
 if(s.game_id&&s.match_phase==='playing'){enter(s.game_id);return}
 $('t-count').textContent=fa(s.count);
 $('t-time-label').textContent=s.phase==='open'?'شروع تورنمنت':s.match_phase==='ready'?'در انتظار تشکیل مسابقه':'شروع دوره بعد';
 $('t-date').textContent=s.starts_at?new Date(s.starts_at).toLocaleString('fa-IR'):'';
 $('t-join').hidden=s.registered&&!s.eliminated&&s.phase!=='done';
 $('t-join').textContent=s.phase==='open'?'ثبت‌نام در تورنمنت':'ثبت‌نام دوره بعد';
 $('t-withdraw').hidden=!(s.phase==='open'&&s.registered);
 if(Date.now()>=noticeUntil)$('t-status').textContent=s.phase==='open'?(s.registered?'ثبت‌نام انجام شد.':'ثبت‌نام باز است.'):s.champion_self?'قهرمان شدی!':s.phase==='done'?'تورنمنت پایان یافت.':s.eliminated?'از این دوره حذف شدی.':s.match_phase==='pending'?'در انتظار مشخص شدن حریف بعدی.':'در انتظار تشکیل مسابقه؛ به‌صورت خودکار وارد بازی می‌شوید.';
 $('t-bracket-section').hidden=s.phase==='open'||!s.matches.length;
 $('t-champion').hidden=s.phase!=='done'||s.champion==null;
 $('t-champion').textContent=s.champion==null?'':'🏆 قهرمان: '+playerName(s,s.champion);if(s.champion!=null){const subtitle=document.createElement('small');subtitle.textContent='TOURNAMENT CHAMPION';$('t-champion').append(subtitle)}
 if(!$('t-bracket-section').hidden)bracket(s);clock();
}
const controls=[['t-join','join'],['t-withdraw','withdraw'],['t-refresh','status']];
const waiting={join:'در حال ثبت‌نام…',withdraw:'در حال لغو ثبت‌نام…'};
function actionError(e){
 return e?.name==='TimeoutError'||e?.name==='AbortError'?'پاسخ سرور دیر رسید؛ وضعیت دوباره بررسی می‌شود.':e?.message||'ارتباط با سرور برقرار نشد.';
}
async function refresh(action='status'){
 if(!accountEmail()){$('t-status').textContent='برای ثبت‌نام ابتدا از صفحه خانه وارد حساب شو.';if(action==='status'){pollDelay=POLL_BASE;schedulePoll()}return}
 if(action==='status'){
  if(polling||pending){schedulePoll();return}
  if(document.hidden){clearTimeout(pollTimer);pollTimer=null;return}
  clearTimeout(pollTimer);pollTimer=null;
  polling=true;const version=revision,email=accountEmail();
  try{
   const next=await tournamentRequest('status');
   if(version===revision&&!pending&&email===accountEmail()){pollDelay=POLL_BASE;render(next)}
  }catch(e){if(version===revision&&!pending&&email===accountEmail()){
   pollDelay=Math.min(POLL_MAX,pollDelay*2);
   if(Date.now()>=noticeUntil)$('t-status').textContent=actionError(e)
  }}
  finally{polling=false;schedulePoll()}
  return;
 }
 if(pending)return;
 pending=true;revision++;noticeUntil=0;
 const email=accountEmail(),id=controls.find(([,a])=>a===action)?.[0],button=$(id),label=button.textContent;
 for(const [key] of controls)$(key).disabled=true;
 button.textContent=waiting[action];$('t-status').textContent=waiting[action];
 try{
  const next=await tournamentRequest(action);
  if(email===accountEmail()){
   button.textContent=label;
   pollDelay=POLL_BASE;
   render(next);
  }
 }catch(e){
  if(email===accountEmail()){noticeUntil=Date.now()+5000;$('t-status').textContent=actionError(e)}
 }finally{
  if(button.textContent===waiting[action])button.textContent=label;
  for(const [key] of controls)$(key).disabled=false;
  pending=false;
  schedulePoll();
 }
}
for(const [id,action] of controls)$(id).onclick=()=>refresh(action);
wakePoll();setInterval(clock,250);addEventListener('pageshow',wakePoll);document.addEventListener('visibilitychange',wakePoll);addEventListener('online',()=>{pollDue=0;wakePoll()});
