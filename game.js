import {initial,legal,apply,side,remaining} from './rules.js';
const $=id=>document.getElementById(id), fa=n=>n.toLocaleString('fa-IR');
const fresh=cpu=>({b:initial(),t:1,cpu,opening:true,ds:[],rolled:[],playing:false,note:''});
import {requestGame} from './network.js';
const online=new URLSearchParams(location.search).has('online');
let remote=null, sending=false, pollTimer, pollInFlight=false, notice='';
const matchId=new URLSearchParams(location.search).get('match');
const quick=new URLSearchParams(location.search).has('quick');
let s=fresh(true),selected=null,timer;
if(!online)try{const saved=JSON.parse(localStorage.getItem('nard-v1'));if(saved?.b?.p?.length===24){
  if(quick&&!saved.cpu){
    localStorage.setItem('nard-local',JSON.stringify(saved));
    const previous=JSON.parse(localStorage.getItem('nard-cpu'));
    if(previous?.cpu&&!previous.winner)s=previous;
  }else if(!quick||!saved.winner)s=saved;
}
if(location.search==='?resume=local'){
  const local=JSON.parse(localStorage.getItem('nard-local'));
  if(local?.cpu===false)s=local;
}}catch{}
const name=t=>t===1?'سفید':'مشکی', robot=()=>s.cpu&&s.t===-1&&!s.opening;
const die=()=>{let a=new Uint8Array(1);do{crypto.getRandomValues(a)}while(a[0]>=252);return 1+a[0]%6};
function roll(){
  if(online){sendAction('roll');return}
  const a=die(),b=die();
  if(s.opening&&a===b){s.rolled=[a,b];s.note='تاس شروع مساوی شد. دوباره بریز.';render();return}
  if(s.opening){s.t=a>b?1:-1;s.opening=false}
  s.ds=a===b?[a,a,a,a]:[a,b];s.rolled=[...s.ds];s.playing=true;s.note='';advance();
}
function advance(previousSource=null){
  if(s.b.off[side(s.t)]===15){s.winner=s.t;s.playing=false}
  else if(!legal(s.b,s.t,s.ds).length){
    s.note=s.ds.length?name(s.t)+' حرکت قانونی دیگری ندارد.':'';
    s.t=-s.t;s.playing=false;s.ds=[];
  }
  selected=s.playing && !s.winner && previousSource!==null && legal(s.b,s.t,s.ds).some(m=>m.from===previousSource)?previousSource:null;
  render();
}
function play(m){if(online){sendAction('move',{source_point:m.from,target_point:m.to,die:m.d});return} s.b=apply(s.b,s.t,m);s.ds=remaining(s.ds,m.d);advance(m.from)}
function computer(options){
  if(!s.playing){roll();return}
  function score(m){
    const b=apply(s.b,s.t,m);
    const blots=b.p.filter(n=>n===s.t).length;
    return 12*b.off[side(s.t)]+8*b.bar[side(-s.t)]-2*blots+m.d*.08;
  }
  play(options.reduce((best,m)=>score(m)>score(best)?m:best));
}
function choose(i,options){
  const move=options.find(m=>m.from===selected&&m.to===i);
  if(move){play(move);return}
  // Clicking a still-playable source again keeps it selected instead of deselecting it.
  selected=options.some(m=>m.from===i)?i:null;render();
}
function render(){
  clearTimeout(timer);if(!online)try{localStorage.setItem('nard-v1',JSON.stringify(s));localStorage.setItem(s.cpu?'nard-cpu':'nard-local',JSON.stringify(s))}catch{}
  const options=s.playing?legal(s.b,s.t,s.ds):[];
  if(s.playing&&s.b.bar[side(s.t)])selected=24;
  const playable=online?remote?.phase==='move'&&remote.seat===s.t&&!sending:!robot()&&!s.winner;
  const field=$('field');field.replaceChildren();
  for(let i=0;i<24;i++){
    const top=i>=12,col=top?i-12:11-i;
    const p=document.createElement('button'),n=s.b.p[i];
    p.className='point '+(top?'':'bottom ')+(i%2?'alt ':'')+(selected===i?'sel ':'')+(selected!==null&&options.some(m=>m.from===selected&&m.to===i)?'target':'');
    p.style.gridColumn=String(col+1+(col>=6?1:0));p.style.gridRow=top?'1':'2';
    p.ariaLabel='خانه '+fa(i+1)+(n?'، '+fa(Math.abs(n))+' مهره '+name(Math.sign(n)):'، خالی');
    p.disabled=!playable||!s.playing;p.onclick=()=>choose(i,options);
    for(let j=0;j<Math.min(5,Math.abs(n));j++){const chip=document.createElement('span');chip.className='stone '+(n>0?'ivory':'onyx');if(j===4&&Math.abs(n)>5)chip.textContent=fa(Math.abs(n));p.append(chip)}
    field.append(p);
  }
  $('black').textContent='● مشکی · '+(s.cpu?'کامپیوتر':'بازیکن دوم');
  $('white').textContent='○ سفید · '+(s.cpu?'شما':'بازیکن اول');
  $('turn').textContent=s.winner?'برد '+name(s.winner):s.opening?'تاس شروع':('نوبت '+name(s.t));
  $('msg').textContent=s.winner?'هر ۱۵ مهره خارج شد.':s.opening?(s.note||'برای هر بازیکن یک تاس می‌ریزی. تاس بزرگ‌تر شروع می‌کند.'):robot()?'کامپیوتر در حال بازی است.':s.playing?(selected===24?'مهرهٔ زده‌شده را وارد کن.':selected===null?'یک مهره انتخاب کن.':'مقصد روشن را لمس کن.'):(s.note||'برای شروع نوبت تاس بریز.');
  $('roll').hidden=s.playing||!!s.winner||robot();$('roll').textContent=s.opening?'تاس شروع':'تاس بریز';
  const dice=$('dice');dice.replaceChildren();let unused=[...s.ds];for(const d of s.rolled){const el=document.createElement('span'),active=unused.includes(d);el.className='die '+(s.playing&&!active?'spent':'');el.textContent='⚀⚁⚂⚃⚄⚅'[d-1];el.ariaLabel='تاس '+fa(d);dice.append(el);if(active)unused=remaining(unused,d)}
  const ix=side(s.t);$('bar').textContent='زده‌شده · '+fa(s.b.bar[ix]);$('bar').disabled=true;
  const out=playable&&options.some(m=>m.from===selected&&m.to===25);$('off').disabled=!out;$('off').className=out?'available':'';$('off').textContent='خروج مهره · '+fa(s.b.off[ix])+' / ۱۵';$('off').onclick=()=>choose(25,options);
  if(online){
    const waiting=!remote||remote.phase==='waiting';
    const ended=remote&&['left','done'].includes(remote.phase);
    $('settings').textContent=ended?'بازی بعدی':waiting?'لغو جست‌وجو':'ترک بازی';
    $('black').textContent='● مشکی · '+(remote?.seat===-1?'شما':'حریف');
    $('white').textContent='○ سفید · '+(remote?.seat===1?'شما':'حریف');
    $('turn').textContent=waiting?'جست‌وجوی حریف':ended?(s.winner?'برد '+name(s.winner):'پایان بازی'):'نوبت '+name(s.t);
    $('msg').textContent=notice || (waiting?'منتظر بازیکن دوم هستی…':ended?(remote.phase==='left'?'بازی با خروج بازیکن پایان یافت.':'هر ۱۵ مهره خارج شد.'):remote.seat!==s.t?'منتظر حرکت حریف…':s.playing?(selected===null?'یک مهره انتخاب کن.':'مقصد روشن را لمس کن.'):'تاس بریز.');
    $('roll').hidden=remote?.phase!=='roll'||remote.seat!==s.t;
    $('roll').disabled=sending;
    return;
  }
  if(robot()&&!s.winner&&!$('dialog').open)timer=setTimeout(()=>computer(options),650);
}
$('roll').onclick=roll;$('settings').onclick=()=>{clearTimeout(timer);$('dialog').showModal()};
$('cancel').onclick=()=>$('dialog').close();$('dialog').onclose=render;
for(const [id,cpu] of [['cpu',true],['local',false]])$(id).onclick=()=>{s=fresh(cpu);selected=null;$('dialog').close();render()};
function accept(state,previousSource=null){
  if(remote && state.id===remote.id && state.version<remote.version)return;
  if(remote?.version!==state.version || remote?.id!==state.id)selected=null;
  remote=state;
  s={...state,cpu:false,opening:false,playing:state.phase==='move',note:''};
  if(previousSource!==null && s.playing && state.seat===s.t && legal(s.b,s.t,s.ds).some(m=>m.from===previousSource))selected=previousSource;
  render();
}
async function sync(){
  clearTimeout(pollTimer);
  if(!sending&&!pollInFlight){
    pollInFlight=true;
    try{
      const state=await requestGame('status',{game_id:matchId});
      if(state.phase==='waiting'){location.replace('./?search');return}
      if(!sending && (notice || !remote || remote.id!==state.id || remote.version!==state.version)){notice='';accept(state)}
    }catch{notice='اتصال برقرار نشد. در حال تلاش دوباره…';render()}
    finally{pollInFlight=false}
  }
  if(!remote||!['left','done'].includes(remote.phase))pollTimer=setTimeout(sync,2200);
}
async function sendAction(action,extra={}){
  if(!remote||sending)return;
  sending=true;render();
  try{
    const state=await requestGame(action,{game_id:remote.id,revision:remote.version,...extra});
    notice='';accept(state,action==='move'?extra.source_point:null);
  }catch{notice='درخواست ثبت نشد. اتصال و نوبت را بررسی کن.'}
  finally{sending=false;render()}
}
if(online){
  s=fresh(false);
  $('settings').onclick=async()=>{
    if(remote&&['done','left'].includes(remote.phase)){location.assign('./?search');return}
    if(remote && remote.phase!=='waiting' && !confirm('از مسابقه خارج شوی؟ برد به حریف می‌رسد.'))return;
    if(remote){await sendAction('leave');if(remote.phase!=='left')return}
    location.assign('./');
  };
  if(matchId)sync();else location.replace('./?search');
}
render();
