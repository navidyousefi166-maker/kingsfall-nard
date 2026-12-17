import {routeMatch} from './tournament-watch.js?v=20261204-route';
import {checkerPlacement,checkerCapture} from './checker-audio.js';
import {initial,legal,moves,apply,side,remaining} from './rules.js';
const $=id=>document.getElementById(id), fa=n=>n.toLocaleString('fa-IR');
const fresh=cpu=>({b:initial(),t:1,cpu,opening:true,ds:[],rolled:[],playing:false,note:''});
import {requestGame,getAvatars,requestRematch,matchChat,voiceSignal,listenMatchRevisions} from './network.js?v=20261202-pipeline';
const online=new URLSearchParams(location.search).has('online');
let remote=null, sending=false, pollTimer, pollInFlight=false, notice='';
const matchId=new URLSearchParams(location.search).get('match');
const quick=new URLSearchParams(location.search).has('quick');
let s=fresh(true),selected=null,timer,animating=false;
let openingReveal=null,openingRevealTimer=null;
const showingOpening=()=>!!openingReveal;
function clearOpeningReveal(){clearTimeout(openingRevealTimer);openingRevealTimer=null;openingReveal=null}
function revealOpening(values){
  clearOpeningReveal();
  openingReveal={values:[...values],until:performance.now()+1200};
  openingRevealTimer=setTimeout(()=>{clearOpeningReveal();render()},1200);
}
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
const checkerNames={arcade:['عاجی','مرجانی'],emerald:['عاجی','مشکی'],sapphire:['مسی','نقره‌ای'],ruby:['رزگلد','سبز یشمی'],obsidian:['طلایی','مشکی'],ocean:['مرجانی','فیروزه‌ای'],violet:['نعناعی','بنفش'],'sky-red':['سفید','قرمز']};
const name=t=>(checkerNames[document.documentElement.dataset.nardTheme]||checkerNames.emerald)[side(t)], robot=()=>s.cpu&&s.t===-1&&!s.opening;
const die=()=>{let a=new Uint8Array(1);do{crypto.getRandomValues(a)}while(a[0]>=252);return 1+a[0]%6};
async function roll(){
  if(animating||sending||s.playing||s.winner||showingOpening())return;
  unlockDiceAudio();
  if(online){sendAction('roll');return}
  if(s.opening){localOpeningRoll(1);return}
  s.openingRolls=null;
  const a=die(),b=die();
  await animateDice([a,b]);
  s.ds=a===b?[a,a,a,a]:[a,b];s.rolled=[...s.ds];s.playing=true;s.note='';advance();
}
function localOpeningRoll(seat){
  if(online||!s.opening||s.winner||showingOpening()||s.cpu&&seat===-1&&!(s.openingRolls?.[0]))return;
  const values=s.openingRolls??[0,0],idx=side(seat);
  if(values[idx])return;
  unlockDiceAudio();playDiceSound();
  s.openingRolls=[...values];s.openingRolls[idx]=die();
  const [a,b]=s.openingRolls;
  if(a&&b){
    revealOpening([a,b]);
    if(a===b){s.openingRolls=[0,0];s.note='تاس‌ها مساوی شد؛ دوباره تاس بریزید.';render();return}
    s.t=a>b?1:-1;s.opening=false;s.ds=[];s.rolled=[];s.playing=false;s.note=name(s.t)+' شروع می‌کند؛ دو تاس تازه بریز.';render();return
  }
  render();
}
function advance(previousSource=null){
  if(s.b.off[side(s.t)]===15){s.winner=s.t;s.playing=false}
  else if(!legal(s.b,s.t,s.ds).length){
    s.note=s.ds.length?name(s.t)+' حرکت قانونی دیگری ندارد.':'';
    s.t=-s.t;s.playing=false;s.ds=[];s.openingRolls=null;
  }
  selected=s.playing && !s.winner && previousSource!==null && legal(s.b,s.t,s.ds).some(m=>m.from===previousSource)?previousSource:null;
  render();
}
// Add multi-die destinations for one checker, never jump a blocked intermediate point.
// Each step must belong to a legal continuation of the whole remaining turn.
function combinedOptions(b,t,ds,source,singles=legal(b,t,ds)){
  if(source===null||source===undefined||ds.length<2)return singles;
  const destinations=new Set(singles.filter(m=>m.from===source).map(m=>m.to));
  const result=[...singles];
  function walk(board,dice,point,path){
    if(!dice.length||point===25)return;
    for(const m of legal(board,t,dice)){
      if(m.from!==point)continue;
      const sequence=[...path,m],next=apply(board,t,m),left=remaining(dice,m.d);
      if(sequence.length>1&&!destinations.has(m.to)){
        destinations.add(m.to);
        result.push({from:source,to:m.to,sequence});
      }
      if(next.off[side(t)]<15)walk(next,left,m.to,sequence);
    }
  }
  walk(b,ds,source,[]);
  return result;
}
async function play(m){
  if(animating||sending)return;
  const sequence=m.sequence||[m];
  if(online){void sendMovesOptimistically(sequence);return}
  const before=s.b,t=s.t;
  let board=before,ds=s.ds;
  for(const step of sequence){
    if(!legal(board,t,ds).some(x=>x.from===step.from&&x.to===step.to&&x.d===step.d))return;
    board=apply(board,t,step);ds=remaining(ds,step.d);
  }
  await animateSequence(before,t,sequence);
  s.b=board;s.ds=ds;advance();
}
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
  if(animating||sending)return;
  const move=options.find(m=>m.from===selected&&m.to===i);
  if(move){play(move);return}
  // Tapping the selected source again cancels selection, including the center bar.
  selected=selected===i?null:options.some(m=>m.from===i)?i:null;render();
}
// Mirror the board vertically for the black seat so both home boards stay next to the right-hand off wells. Game point IDs stay unchanged.
const viewIndex=i=>online&&remote?.seat===-1?23-i:i;
function renderBoard(board,options,playable){
  const field=$('field');field.replaceChildren();
  for(let i=0;i<24;i++){
    const v=viewIndex(i),top=v>=12,col=top?v-12:11-v;
    const p=document.createElement('button'),n=board.p[i];
    p.className='point '+(top?'':'bottom ')+(i%2?'alt ':'')+(selected===i?'sel ':'')+(selected!==null&&options.some(m=>m.from===selected&&m.to===i)?'target':'');
    p.style.gridColumn=String(col+1+(col>=6?1:0));p.style.gridRow=top?'1':'2';
    p.ariaLabel='خانه '+fa(i+1)+(n?'، '+fa(Math.abs(n))+' مهره '+name(Math.sign(n)):'، خالی');
    p.disabled=!playable;p.dataset.point=String(i);p.onclick=()=>choose(i,options);
    for(let j=0;j<Math.min(5,Math.abs(n));j++){const chip=document.createElement('span');chip.className='stone '+(n>0?'ivory':'onyx');if(j===4&&Math.abs(n)>5)chip.textContent=fa(Math.abs(n));p.append(chip)}
    field.append(p);
  }
  // Both colors have a separate stack on the real center bar.
  for(const t of [1,-1]){
    const count=board.bar[side(t)],bar=document.createElement('button');
    const bottom=t===(online&&remote?.seat===-1?-1:1);
    bar.type='button';
    bar.className='captured-stack'+(selected===24&&s.t===t&&count?' bar-selected':'');
    bar.style.gridRow=bottom?'2':'1';
    bar.dataset.barColor=String(t);
    bar.ariaLabel=fa(count)+' مهرهٔ زده‌شدهٔ '+name(t);
    bar.disabled=!playable||s.t!==t||!count||!options.some(m=>m.from===24);
    bar.onclick=()=>choose(24,options);
    for(let j=0;j<Math.min(5,count);j++){
      const chip=document.createElement('span');
      chip.className='stone '+(t===1?'ivory':'onyx');
      if(j===4&&count>5)chip.textContent=fa(count);
      bar.append(chip);
    }
    field.append(bar);
  }
  // Borne-off checkers occupy their own recessed tray; never mix them with captures.
  for(const t of [1,-1]){
    const count=board.off[side(t)],well=document.createElement('button');
    const bottom=t===(online&&remote?.seat===-1?-1:1);
    const available=!!playable&&s.t===t&&selected!==null&&options.some(m=>m.from===selected&&m.to===25);
    well.type='button';well.className='off-well'+(available?' available':'');
    well.style.gridRow=bottom?'2':'1';well.dataset.offColor=String(t);
    well.ariaLabel='مهره‌های خارج‌شدهٔ '+name(t)+'، '+fa(count)+' از ۱۵';
    well.disabled=!available;well.onclick=()=>choose(25,options);
    const pile=document.createElement('span');pile.className='off-pile';pile.setAttribute('aria-hidden','true');
    for(let j=0;j<count;j++){
      const chip=document.createElement('span');chip.className='stone '+(t===1?'ivory':'onyx');
      chip.style.gridRow=String(15-j);pile.append(chip);
    }
    const label=document.createElement('span');label.className='off-count';label.textContent=fa(count)+'/۱۵';
    well.append(pile,label);field.append(well);
  }
}
const boardKey=b=>[b.p.join(','),b.bar.join(','),b.off.join(',')].join('/');
function inferMoves(previous,next){
  if(!previous||previous.id!==next.id||boardKey(previous.b)===boardKey(next.b))return [];
  const t=previous.t;
  const dice=previous.phase==='move'?previous.ds:previous.phase==='roll'?next.rolled:[];
  if(!Array.isArray(dice)||!dice.length||dice.length>4||dice.some(d=>!Number.isInteger(d)||d<1||d>6))return [];
  const target=boardKey(next.b),seen=new Set();let visits=0;
  function search(b,ds,path){
    const key=boardKey(b);
    if(key===target)return path;
    if(!ds.length||++visits>1800)return null;
    const memo=key+'/'+ds.slice().sort().join(',');
    if(seen.has(memo))return null;seen.add(memo);
    for(const d of new Set(ds)){
      for(const m of moves(b,t,d)){
        const result=search(apply(b,t,m),remaining(ds,d),[...path,m]);
        if(result)return result;
      }
    }
    return null;
  }
  return search(previous.b,dice,[])||[];
}
async function flyChecker(b,t,m){
  if(typeof Element.prototype.animate!=='function')return;
  const field=$('field');
  const point=i=>field.querySelector('[data-point="'+i+'"]');
  const from=m.from===24?field.querySelector('[data-bar-color="'+t+'"]'):point(m.from);
  const to=m.to===25?field.querySelector('[data-off-color="'+t+'"] .off-pile'):point(m.to);
  if(!from||!to)return;
  const sourceChip=from.querySelector('.stone:last-child');
  const sample=sourceChip||field.querySelector('.stone');
  const a=(sourceChip||from).getBoundingClientRect(),z=to.getBoundingClientRect();
  const sampleRect=sample?.getBoundingClientRect();
  const size=Math.max(8,Math.min(sampleRect?.width||z.width*.65,sampleRect?.height||z.width*.65));
  if(!a.width||!z.width||!Number.isFinite(size))return;
  const x=a.left+(a.width-size)/2,y=a.top+(a.height-size)/2;
  const n=m.to===25?0:Math.min(4,Math.max(0,b.p[m.to]*t));
  const existing=m.to===25?null:to.querySelector('.stone');
  const height=existing?.getBoundingClientRect().height||size;
  const destX=z.left+(z.width-size)/2;
  const destY=m.to===25?z.bottom-(b.off[side(t)]+.5)*z.height/15-size/2:!to.classList.contains('bottom')?z.top+1+n*height:z.bottom-1-size-n*height;
  const dx=destX-x,dy=destY-y;
  const ghost=document.createElement('span');
  ghost.className='stone '+(t===1?'ivory':'onyx');
  ghost.setAttribute('aria-hidden','true');
  Object.assign(ghost.style,{position:'fixed',left:x+'px',top:y+'px',width:size+'px',height:size+'px',maxWidth:'none',maxHeight:'none',margin:'0',pointerEvents:'none',zIndex:'9999',willChange:'transform'});
  const hide=sourceChip&&(m.from===24?b.bar[side(t)]<=5:Math.abs(b.p[m.from])<=5);
  if(hide)sourceChip.style.visibility='hidden';
  document.body.append(ghost);
  try{
    const animation=ghost.animate([
      {transform:'translate(0px,0px) scale(1)',offset:0},
      {transform:'translate('+dx*.5+'px,'+(dy*.5-12)+'px) scale(1.13)',offset:.5},
      {transform:'translate('+dx+'px,'+dy+'px) '+(m.to===25?'scale(.85,.28)':'scale(1)'),offset:1}
    ],{duration:250,easing:'cubic-bezier(.25,.65,.25,1)',fill:'forwards'});
    await animation.finished;
  }finally{ghost.remove();if(hide)sourceChip.style.visibility=''}
}
async function flyCaptured(b,t,m){
  if(m.to===25||b.p[m.to]!==-t||typeof Element.prototype.animate!=='function')return;
  const field=$('field'),chip=field.querySelector('[data-point="'+m.to+'"] .stone');
  const bar=field.querySelector('[data-bar-color="'+(-t)+'"]');
  if(!chip||!bar)return;
  const a=chip.getBoundingClientRect(),z=bar.getBoundingClientRect(),size=a.width;
  if(!size||!z.height)return;
  const count=Math.min(5,b.bar[side(-t)]+1);
  const x=z.left+z.width/2-size/2-a.left;
  const y=z.top+z.height/2+(count/2-1)*size-a.top;
  const ghost=chip.cloneNode(true);
  ghost.setAttribute('aria-hidden','true');
  Object.assign(ghost.style,{position:'fixed',left:a.left+'px',top:a.top+'px',width:size+'px',height:size+'px',maxWidth:'none',maxHeight:'none',margin:'0',pointerEvents:'none',zIndex:'9999'});
  chip.style.visibility='hidden';
  document.body.append(ghost);
  try{
    await ghost.animate([{transform:'translate(0,0)'},{transform:'translate('+x+'px,'+y+'px)'}],{duration:250,easing:'cubic-bezier(.25,.65,.25,1)',fill:'forwards'}).finished;
  }finally{ghost.remove();chip.style.visibility=''}
}
async function animateSequence(board,t,sequence){
  if(!sequence.length||document.hidden)return;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){
    let b=board;
    for(const m of sequence){playCheckerSound(m.to!==25&&b.p[m.to]===-t);b=apply(b,t,m)}
    return;
  }
  animating=true;clearTimeout(timer);
  $('roll').disabled=true;$('off').disabled=true;$('settings').disabled=true;
  let b=board;
  try{
    renderBoard(b,[],false);
    for(const m of sequence){
      if(!document.hidden)await Promise.all([flyChecker(b,t,m),flyCaptured(b,t,m)]);
      playCheckerSound(m.to!==25&&b.p[m.to]===-t);
      b=apply(b,t,m);
      renderBoard(b,[],false);
    }
  }catch{/* Animation is cosmetic; the authoritative state still advances. */}
  finally{animating=false;$('roll').disabled=false;$('settings').disabled=false}
}
// Four legal dice remain in the state; show two physical dice.
function dicePresentation(rolled,ds,playing){
  const values=rolled.slice(0,2);
  const isDouble=playing&&values.length===2&&values[0]===values[1];
  let unused=[...ds];
  const count=isDouble?ds.filter(d=>d===values[0]).length:0;
  const faces=values.map((d,i)=>{
    const active=isDouble?count>(i===0?2:0):unused.includes(d);
    if(!isDouble&&active)unused=remaining(unused,d);
    return {d,spent:playing&&!active};
  });
  return {faces,count,isDouble};
}
// Grid cells are numbered left to right, top to bottom.
const pipCells = [[],[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]];
function pipFace(value, rotation = '') {
  const panel = document.createElement('span');
  panel.className = 'nard-pips';
  panel.setAttribute('aria-hidden','true');
  if (rotation) panel.style.transform = rotation + ' translateZ(.5em)';
  for (const cell of pipCells[value]) {
    const pip = document.createElement('i');
    pip.style.gridArea = Math.ceil(cell / 3) + ' / ' + ((cell - 1) % 3 + 1);
    panel.append(pip);
  }
  return panel;
}
function tumbleDie(el, direction) {
  // Opposite faces add to seven. The spin never reads the actual roll.
  const sides = ['rotateY(0deg)','rotateY(90deg)','rotateX(90deg)',
    'rotateX(-90deg)','rotateY(-90deg)','rotateY(180deg)'];
  if (!el.animate || !CSS.supports('transform-style','preserve-3d')) {
    el.append(pipFace(direction === 1 ? 3 : 5));
    return;
  }
  sides.forEach((side,i) => el.append(pipFace(i+1,side)));
  const frames = [];
  // Two parabolic flights, losing vertical speed after impact.
  for (let k=0;k<=40;k++) {
    const t=k/40, u=t<.6?t/.6:(t-.6)/.4;
    const h=4*u*(1-u)*(t<.6?.88:.26);
    const x=direction*(1-t)*(1-t)*1.45;
    const spin=(1-t)*(1-t);
    frames.push({transform:'perspective(12em) translate('+x+'em,'+(-h)+'em) rotateX('+
      (spin*540)+'deg) rotateY('+(direction*spin*450)+'deg)'});
  }
  el.animate(frames,{duration:660,fill:'both'});
}
function drawDice(rolled,ds=[],playing=false){
  const dice=$('dice'),countEl=$('dice-count');
  const view=dicePresentation(rolled,ds,playing);
  dice.replaceChildren();
  for(const {d,spent} of view.faces){
    const el=document.createElement('span');
    el.className='die'+(spent?' spent':'');
    el.append(pipFace(d));
    el.ariaLabel='تاس '+fa(d);
    dice.append(el);
  }
  if(countEl){countEl.hidden=!view.isDouble;countEl.textContent=view.isDouble?fa(view.count)+' حرکت':''}
}
// Locally bundled dice sound sample, decoded once and reused.
let diceAudio=null,diceBuffer=null,diceLoading=null;
function unlockDiceAudio(){
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
  if(!diceAudio||diceAudio.state==='closed'){diceAudio=new Audio();diceBuffer=null;diceLoading=null}
  const ctx=diceAudio;
  if(ctx.state!=='running')void ctx.resume().catch(()=>{});
  prepareCheckerAudio(ctx);
  if(!diceBuffer&&!diceLoading){
   diceLoading=import('./dice-audio.js').then(({diceWav})=>Uint8Array.from(atob(diceWav.slice(diceWav.indexOf(',')+1)),c=>c.charCodeAt(0)).buffer).then(b=>ctx.decodeAudioData(b)).then(b=>{if(ctx===diceAudio)diceBuffer=b;return b}).catch(()=>null).finally(()=>{if(ctx===diceAudio)diceLoading=null});
  }
 }catch{}
}
document.addEventListener('pointerdown',unlockDiceAudio,{passive:true});
document.addEventListener('pointerup',unlockDiceAudio,{passive:true});
document.addEventListener('click',unlockDiceAudio,{passive:true});
document.addEventListener('keydown',unlockDiceAudio);
function playDiceSound(){
 const ctx=diceAudio;if(!ctx||document.hidden)return;
 const start=performance.now();
 function play(buffer){
  if(!buffer||ctx.state!=='running'||document.hidden||performance.now()-start>900)return;
  try{
   const source=ctx.createBufferSource(),gain=ctx.createGain();
   source.buffer=buffer;
   const now=ctx.currentTime, duration=buffer.duration;
   gain.gain.setValueAtTime(.8,now);
   source.connect(gain);gain.connect(ctx.destination);
   source.onended=()=>{source.disconnect();gain.disconnect()};
   source.start(now,0,duration);
  }catch{}
 }
 if(diceBuffer)play(diceBuffer);else if(diceLoading)void diceLoading.then(play);
}
// Recorded checker effects, decoded locally through the same unlocked audio context.
let checkerContext=null,checkerClips=null;
function prepareCheckerAudio(ctx){
  if(checkerContext!==ctx){checkerContext=ctx;checkerClips=null}
  if(!checkerClips){
    const decode=encoded=>ctx.decodeAudioData(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer).catch(()=>null);
    checkerClips=[decode(checkerPlacement),decode(checkerCapture)];
  }
  return checkerClips;
}
function playCheckerSound(captured){
  const ctx=diceAudio;
  if(!ctx||document.hidden)return;
  const start=performance.now();
  try{
    void prepareCheckerAudio(ctx)[captured?1:0].then(buffer=>{
      if(!buffer||ctx!==diceAudio||ctx.state!=='running'||document.hidden||performance.now()-start>500)return;
      const source=ctx.createBufferSource(),gain=ctx.createGain();
      source.buffer=buffer;
      gain.gain.value=captured ? .65 : 1.45;
      source.connect(gain);gain.connect(ctx.destination);
      source.onended=()=>{source.disconnect();gain.disconnect()};
      source.start();
    }).catch(()=>{});
  }catch{}
}

async function animateDice(rolled){
  if(rolled.length<2||document.hidden)return;
  playDiceSound();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  animating=true;clearTimeout(timer);
  $('roll').hidden=true;$('roll').disabled=true;$('off').disabled=true;$('settings').disabled=true;
  const dice=$('dice');
  renderBoard(s.b,[],false);
  // Keep the server-confirmed result out of the visible faces until the spin ends.
  dice.replaceChildren();
  dice.setAttribute('aria-busy','true');
  $('dice-count').hidden=true;$('dice-count').textContent='';
  for(let i=0;i<2;i++){
    const face=document.createElement('span');
    face.className='die';face.setAttribute('aria-hidden','true');
    dice.append(face);
    tumbleDie(face,i ? 1 : -1);
  }
  dice.classList.add('rolling');
  try{await new Promise(resolve=>setTimeout(resolve,660))}
  finally{
    dice.classList.remove('rolling');dice.removeAttribute('aria-busy');
    drawDice(rolled);
    animating=false;$('roll').disabled=false;$('settings').disabled=false;
  }
}
// The countdown uses a monotonic local clock anchored to server timestamps.
let clockEnd=0,clockKey='',clockChecked=false;
const clocks={};
if(online){
  const board=document.querySelector('.match-layout .board');
  const wrapper=document.createElement('div');wrapper.className='timed-board';
  board.before(wrapper);
  function createClock(key,label){
    const row=document.createElement('div');row.className='match-clock-row';row.dataset.player=key;
    const player=document.createElement('span');player.className='match-clock-player';
    const dot=document.createElement('i');dot.className='match-clock-dot';dot.setAttribute('aria-hidden','true');
    const nameLabel=document.createElement('span');nameLabel.className='match-clock-name';nameLabel.textContent=label;nameLabel.dir='auto';nameLabel.style.cssText='min-width:0;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
    const avatar=document.createElement('img');avatar.alt='';avatar.hidden=true;avatar.style.cssText='width:44px;height:44px;object-fit:cover;border-radius:50%;border:1px solid var(--nard-line,#456050);flex:none';
    player.append(avatar,dot,nameLabel);
    let voiceRequest=null;
    if(key==='opponent'){
      voiceRequest=document.createElement('span');voiceRequest.className='match-voice-request';voiceRequest.hidden=true;voiceRequest.setAttribute('role','status');
      voiceRequest.style.cssText='display:inline-flex;align-items:center;gap:4px;max-width:180px;min-width:0;padding:4px 7px;border-radius:9px;border:1px solid var(--nard-line,#456050);background:var(--nard-glow,#244a3c);color:var(--nard-fg,#fbf1db);font-size:10px;font-weight:normal;line-height:1.55';
      const mic=document.createElement('span');mic.textContent='🎙';mic.setAttribute('aria-hidden','true');mic.style.cssText='font-size:17px;flex:none';
      const hint=document.createElement('span');hint.textContent='حریف درخواست می‌کند میکروفون را روشن کنی.';
      voiceRequest.append(mic,hint);player.append(voiceRequest);
      player.style.flexWrap='wrap';player.style.minWidth='0';
    }
    const value=document.createElement('span');value.className='match-clock-value';value.setAttribute('role','timer');value.setAttribute('aria-label',label+'، زمان باقی‌مانده');value.textContent='00:30';
    row.append(player,value);clocks[key]={row,dot,value,avatar,voiceRequest,nameLabel};return row;
  }
  wrapper.append(createClock('opponent','حریف'),board,createClock('self','شما'));
  document.querySelector('.match-layout').classList.add('has-player-clocks');
}
let avatarMatch=null;
function refreshMatchAvatars(state){
  if(!online||!state?.id||state.phase==='waiting'||avatarMatch===state.id)return;
  avatarMatch=state.id;
  void getAvatars(state.id).then(images=>{
    if(avatarMatch!==state.id)return;
    for(const [key,c] of Object.entries(clocks)){
      const data=images[key];
      const fallback=key==='self'?'شما':'حریف';
      const username=images[key+'_username'];
      c.nameLabel.textContent=username||fallback;c.nameLabel.title=username||fallback;
      c.value.setAttribute('aria-label',(username||fallback)+'، زمان باقی‌مانده');
      c.avatar.hidden=!data;
      if(data)c.avatar.src='data:image/jpeg;base64,'+data;
    }
  }).catch(()=>{if(avatarMatch===state.id)avatarMatch=null});
}
function anchorClock(state){
  const key=state.id+':'+state.turn_deadline;
  const left=Date.parse(state.turn_deadline)-Date.parse(state.server_now);
  if(!state.turn_deadline||!Number.isFinite(left)){clockEnd=0;clockKey='';return}
  const candidate=performance.now()+Math.max(0,left);
  if(key!==clockKey){clockEnd=candidate;clockKey=key;clockChecked=false}
  else clockEnd=Math.min(clockEnd,candidate);
}
function tickClock(){
  if(!online)return;
  const active=remote&&['roll','move'].includes(remote.phase)&&clockEnd>0;
  const sec=active?Math.max(0,Math.min(30,Math.ceil((clockEnd-performance.now())/1000))):30;
  const selfSeat=remote?.seat===-1?-1:1;
  for(const [key,c] of Object.entries(clocks)){
    const seat=key==='self'?selfSeat:-selfSeat;
    c.dot.dataset.seat=String(seat);
    const running=!!active&&(remote.opening_pending||remote.t===seat);
    const expired=remote?.end_reason==='timeout'&&remote.winner===-seat||remote?.end_reason==='opening_timeout'&&remote.winner!==seat;
    const time=expired?0:running?sec:30;
    c.value.textContent='00:'+String(time).padStart(2,'0');
    c.value.classList.toggle('running',running);
    c.value.classList.toggle('urgent',expired||running&&sec<=5);
  }
  if(active&&sec===0&&!clockChecked&&!sending&&!animating&&!pollInFlight){clockChecked=true;void sync()}
}
if(online)setInterval(tickClock,100);
// A result is shown once per completed match, only after authoritative confirmation online.
let presentedResult=null;
const resultDialog=$('match-result');
let resultTimer=null,resultUntil=0,rematchBusy=false,rematchLeaving=false;
function stopResultTimer(){clearInterval(resultTimer);resultTimer=null}
async function rematchAction(action){
 if(!online||!remote?.id||rematchBusy||rematchLeaving)return;
 rematchBusy=true;
 try{
  const result=await requestRematch(remote.id,action);
  if(result.state==='matched'&&result.id){
   if(await routeMatch({explicit:true})){rematchLeaving=true;stopResultTimer();return;}
  }
  if(!resultDialog.open)return;
  const btn=$('result-rematch'),msg=$('rematch-status');
  if(result.state==='open'){
   btn.disabled=!!result.self;
   btn.textContent=result.self?'در انتظار حریف…':result.opponent?'قبول ریمچ':'ریمچ';
   msg.textContent=result.self?'درخواست ریمچ ارسال شد.':result.opponent?'حریف درخواست ریمچ داده است.':'';
  }else{
   btn.disabled=true;msg.textContent=result.state==='busy'?'یکی از بازیکنان وارد بازی دیگری شده است.':'فرصت ریمچ پایان یافت.';
  }
 }catch{if(resultDialog.open){$('rematch-status').textContent='ارتباط برقرار نشد؛ دوباره تلاش کن.';if(action==='offer')$('result-rematch').disabled=false}}
 finally{rematchBusy=false}
}
function startResultTimer(){
 stopResultTimer();resultUntil=performance.now()+10000;
 $('result-countdown').textContent='بازگشت به خانه: ۱۰ ثانیه';
 $('result-rematch').hidden=!!(remote?.tournament_id||remote?.lobby_id);$('result-rematch').disabled=false;$('result-rematch').textContent='ریمچ';$('rematch-status').textContent='';
 let lastPoll=0;
 resultTimer=setInterval(()=>{
  if(!resultDialog.open){stopResultTimer();return}
  const left=Math.max(0,Math.ceil((resultUntil-performance.now())/1000));
  $('result-countdown').textContent='بازگشت به خانه: '+fa(left)+' ثانیه';
  if(left===0){stopResultTimer();if(!rematchLeaving){if(online&&remote?.id&&!remote.tournament_id&&!remote.lobby_id)void requestRematch(remote.id,'decline').catch(()=>{});location.replace('./')}return}
  if(online&&!remote?.tournament_id&&!remote?.lobby_id&&performance.now()-lastPoll>=900){lastPoll=performance.now();void rematchAction('status')}
 },200);
 if(online&&!remote?.tournament_id&&!remote?.lobby_id)void rematchAction('status');
}
async function closeResult(destination=null){
 stopResultTimer();
 if(online&&remote?.id&&!remote.tournament_id&&!remote.lobby_id&&!rematchLeaving){
  // Wait for any in-flight offer to finish before declining; both are serialized by the server.
  while(rematchBusy&&!rematchLeaving)await new Promise(r=>setTimeout(r,50));
  if(rematchLeaving)return;
  try{
   const result=await requestRematch(remote.id,'decline');
   if(result.state==='matched'&&result.id&&await routeMatch({explicit:true})){rematchLeaving=true;return}
  }catch{}
 }
 if(resultDialog.open)resultDialog.close();
 if(destination)location.assign(destination);
}
$('result-rematch').onclick=()=>{
 if(online){$('result-rematch').disabled=true;void rematchAction('offer')}
 else{resultDialog.close();s=fresh(s.cpu);selected=null;presentedResult=null;render()}
};
resultDialog.addEventListener('cancel',e=>{e.preventDefault()});
resultDialog.addEventListener('close',stopResultTimer);
function showMatchResult(){
  const winner=online?remote?.winner:s.winner;
  const ended=online?remote&&['done','left'].includes(remote.phase):!!winner;
  if(!ended){presentedResult=null;if(resultDialog.open)resultDialog.close();return}
  if((!winner&&!(online&&remote?.end_reason==='opening_timeout'))||animating||sending)return;
  const key=online?remote.id+':'+remote.phase+':'+winner:'local:'+winner;
  if(presentedResult===key)return;
  presentedResult=key;
  const self=online?remote.seat:1, localDuel=!online&&!s.cpu;
  const win=!!winner&&(localDuel||winner===self);
  resultDialog.dataset.win=String(win);
  $('result-title').textContent=localDuel?'برد '+name(winner):win?'پیروز شدی!':'این بار باختی';
  $('result-reason').textContent=online&&remote.end_reason==='opening_timeout'?(!winner?'هیچ‌کدام در مهلت ۳۰ ثانیه تاس نریختید؛ هر دو بازنده شدید.':win?'حریف در مهلت ۳۰ ثانیه تاس نریخت.':'در مهلت ۳۰ ثانیه تاس نریختی.'):online&&remote.end_reason==='timeout'?(win?'زمان حریف تمام شد.':'زمان شما تمام شد.'):online&&remote.phase==='left'?(win?'حریف مسابقه را ترک کرد.':'مسابقه را ترک کردی.'):'تمام ۱۵ مهرهٔ برنده از تخته خارج شدند.';
  $('result-first-label').textContent=localDuel?name(1):'شما';
  $('result-second-label').textContent=localDuel?name(-1):s.cpu?'کامپیوتر':'حریف';
  $('result-first-score').textContent=fa(s.b.off[side(self)])+' / ۱۵';
  $('result-second-score').textContent=fa(s.b.off[side(-self)])+' / ۱۵';
  const confetti=resultDialog.querySelector('.result-confetti');confetti.replaceChildren();
  if(win&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const colors=['#f1ce7b','#f4e3ba','#65c6a0','#ec9b76','#a9c8ef'];
    for(let i=0;i<32;i++){
      const piece=document.createElement('i');
      piece.style.cssText='left:'+((i*37)%100)+'%;background:'+colors[i%colors.length]+';animation-delay:'+((i%8)*.075)+'s;animation-duration:'+(2.2+(i%5)*.15)+'s';
      confetti.append(piece);
    }
  }
  if($('dialog').open)$('dialog').close();
  if(!resultDialog.open){resultDialog.showModal();startResultTimer()}
}
$('result-home').onclick=()=>void closeResult('./');
// Chat traffic uses a separate RPC; it never acquires the gameplay request lock.
const chatToggle=$('match-chat-toggle'),chatPanel=$('match-chat'),chatList=$('match-chat-messages'),chatInput=$('match-chat-input'),chatSend=$('match-chat-send'),chatStatus=$('match-chat-status');
let chatGame=null,chatCursor=0,chatUnread=0,chatTimer=null,chatBusy=false,chatClosed=false,chatMuted=false;
const chatMute=document.createElement('button');
chatMute.type='button';chatMute.id='match-chat-mute';chatMute.hidden=true;
chatToggle.parentElement.append(chatMute);
function chatMuteUI(){
 chatMute.textContent=chatMuted?'رفع مسدودی':'مسدود کردن حریف';
 chatMute.title=chatMuted?'باز کردن پیام و تماس حریف':'قطع پیام و تماس صوتی حریف';
 chatMute.setAttribute('aria-label',chatMute.title);
 chatMute.setAttribute('aria-pressed',String(chatMuted));
 const heading=chatPanel.querySelector('.chat-heading small');
 heading.textContent=chatMuted?'پیام و تماس صوتی حریف مسدود است.':'فقط دو بازیکن همین مسابقه';
}
function chatEmpty(){
 if(chatList.querySelector('.chat-bubble'))return;
 let empty=chatList.querySelector('.chat-empty');
 if(!empty){empty=document.createElement('p');empty.className='chat-empty';chatList.append(empty)}
 empty.textContent=chatMuted?'نمایش پیام‌های حریف قطع است.':'هنوز پیامی نمایش داده نشده است.';
}
function setChatMuted(muted){
 chatMuted=muted;
 if(chatGame){try{sessionStorage.setItem('nard-match-muted:'+chatGame,muted?'1':'0')}catch{}}
 if(muted){chatList.querySelectorAll('.chat-bubble:not(.mine)').forEach(b=>b.remove());chatUnread=0;chatBadge()}
 chatMuteUI();chatEmpty();
 if(muted){voiceStop();voiceAudio.muted=true;}
 else{voiceAudio.muted=false;voicePassiveAt=-Infinity;}
 updateVoice();
}
chatMute.onclick=()=>setChatMuted(!chatMuted);
chatMuteUI();
function chatBadge(){
 const badge=chatToggle.querySelector('.chat-unread');badge.hidden=chatUnread===0;badge.textContent=fa(Math.min(chatUnread,99))+(chatUnread>99?'+':'');
}
function chatOpen(open){
 chatPanel.hidden=!open;chatToggle.setAttribute('aria-expanded',String(open));
 if(open){chatUnread=0;chatBadge();chatList.scrollTop=chatList.scrollHeight;void chatPoll()}
}
function appendChat(messages){
 for(const m of messages||[]){
  const id=Number(m.id);if(!Number.isSafeInteger(id)||id<=chatCursor)continue;
  chatCursor=id;
  if(chatMuted&&!m.mine)continue;
  chatList.querySelector('.chat-empty')?.remove();
  const bubble=document.createElement('div');bubble.className='chat-bubble'+(m.mine?' mine':'');
  const body=document.createElement('div');body.textContent=m.text;body.dir='auto';bubble.append(body);
  const time=document.createElement('time');time.textContent=new Date(m.time).toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'});bubble.append(time);chatList.append(bubble);
  if(!m.mine&&chatPanel.hidden)chatUnread++;
  while(chatList.children.length>200)chatList.firstElementChild.remove();
 }
 chatBadge();
 if(!chatPanel.hidden)chatList.scrollTop=chatList.scrollHeight;
}
async function chatPoll(message=null){
 if(!chatGame||chatClosed||chatBusy)return;
 chatBusy=true;const id=chatGame;
 if(message!==null)chatSend.disabled=true;
 try{
  const result=await matchChat(id,chatCursor,message);
  if(id!==chatGame)return;
  if(result.closed){chatClosed=true;chatInput.disabled=true;chatSend.disabled=true;chatStatus.textContent='مسابقه پایان یافت.';clearInterval(chatTimer);return}
  appendChat(result.messages);
  if(message!==null&&chatInput.value.trim()===message)chatInput.value='';
  chatStatus.textContent='';
 }catch{if(id===chatGame)chatStatus.textContent=message!==null?'ارسال انجام نشد؛ دوباره تلاش کن.':'اتصال چت برقرار نیست.'}
 finally{chatBusy=false;if(id===chatGame&&!chatClosed)chatSend.disabled=false}
}
function updateChat(){
 if(!online||!remote||!['roll','move'].includes(remote.phase)){
  clearInterval(chatTimer);chatTimer=null;chatGame=null;chatClosed=true;chatToggle.hidden=true;chatMute.hidden=true;chatMuted=false;chatOpen(false);return
 }
 if(chatGame===remote.id)return;
 clearInterval(chatTimer);chatGame=remote.id;chatClosed=false;chatCursor=0;chatUnread=0;
 chatList.replaceChildren();
 chatMuted=false;try{chatMuted=sessionStorage.getItem('nard-match-muted:'+chatGame)==='1'}catch{}
 chatMuteUI();chatEmpty();
 chatInput.disabled=false;chatSend.disabled=false;chatStatus.textContent='';chatToggle.hidden=false;chatMute.hidden=false;chatBadge();
 chatTimer=setInterval(()=>{if(!document.hidden)void chatPoll()},1800);void chatPoll();
}
chatToggle.onclick=()=>chatOpen(chatPanel.hidden);
$('match-chat-close').onclick=()=>chatOpen(false);
$('match-chat-form').addEventListener('submit',e=>{e.preventDefault();const msg=chatInput.value.trim();if(msg&&msg.length<=300&&!chatBusy)void chatPoll(msg)});


const voiceJoin=$('voice-join'),voiceAudio=$('voice-audio');
let voiceGame=null,voiceSession=null,voiceEpoch=null,voicePC=null,voiceStream=null,voiceTimer=null,voiceBusy=false,voiceLastOK=0,voiceJoining=false,voiceRun=0,voicePassiveAt=-Infinity;
const voiceSupported=!!(window.RTCPeerConnection&&navigator.mediaDevices?.getUserMedia&&window.isSecureContext);
const voiceIdle='🎙 گفت‌وگوی صوتی';
function showVoiceRequest(show){const notice=clocks.opponent?.voiceRequest;if(notice)notice.hidden=!show;}
function voiceText(text,active=false){
 voiceJoin.textContent=text;voiceJoin.setAttribute('aria-pressed',String(active));voiceJoin.classList.toggle('voice-active',active);
}
function voiceEnableMic(enabled){
 if(voiceStream)for(const track of voiceStream.getAudioTracks())track.enabled=enabled;
}
function voiceClosePeer(){
 voiceEnableMic(false);
 if(voicePC){voicePC.ontrack=null;voicePC.onconnectionstatechange=null;voicePC.close();voicePC=null}
 voiceAudio.srcObject=null;voiceEpoch=null;
}
function voiceStop(notify=true){
 const game=voiceGame,session=voiceSession;
 ++voiceRun;voiceSession=null;voiceJoining=false;voiceBusy=false;clearInterval(voiceTimer);voiceTimer=null;
 voiceClosePeer();
 if(voiceStream){for(const track of voiceStream.getTracks())track.stop();voiceStream=null}
 voiceAudio.muted=false;voiceJoin.disabled=false;showVoiceRequest(false);voicePassiveAt=-Infinity;voiceText(voiceIdle);
 if(notify&&game&&session)void voiceSignal(game,'leave',session).catch(()=>{});
}
function voiceActive(){return online&&remote&&['roll','move'].includes(remote.phase)}
function voiceWaitICE(pc){
 if(pc.iceGatheringState==='complete')return Promise.resolve();
 return new Promise(resolve=>{
  let timer;
  const done=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve()};
  const check=()=>{if(pc.iceGatheringState==='complete'||pc.signalingState==='closed')done()};
  pc.addEventListener('icegatheringstatechange',check);timer=setTimeout(done,3200);
 });
}
function voiceCreatePeer(epoch){
 voiceClosePeer();voiceEpoch=epoch;
 const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun.cloudflare.com:3478'}]});
 voicePC=pc;
 // Both players explicitly join before the disabled audio track is negotiated.
 const track=voiceStream?.getAudioTracks()[0];
 if(!track)throw Error('Microphone unavailable');
 pc.addTrack(track,voiceStream);
 pc.ontrack=e=>{if(voicePC!==pc)return;voiceAudio.srcObject=e.streams[0]||new MediaStream([e.track]);void voiceAudio.play().catch(()=>{if(voicePC===pc)voiceText('🔊 فعال‌کردن صدا',true)})};
 pc.onconnectionstatechange=()=>{
  if(voicePC!==pc)return;
  if(pc.connectionState==='connected'){
   voiceEnableMic(true);voiceText('🔴 قطع تماس',true);
   void voiceAudio.play().catch(()=>{if(voicePC===pc)voiceText('🔊 فعال‌کردن صدا',true)});
  }else if(pc.connectionState==='failed'){voiceStop();voiceText('🎙 تلاش دوباره')}
  else if(pc.connectionState==='disconnected'){voiceEnableMic(false);voiceText('در حال اتصال… ×',true)}
 };
 return pc;
}
async function voicePoll(action='heartbeat'){
 if(chatMuted||!voiceSession||voiceBusy||!voiceActive())return;
 const game=voiceGame,session=voiceSession,run=voiceRun;
 voiceBusy=true;
 try{
  const result=await voiceSignal(game,action,session);
  if(run!==voiceRun)return;
  if(result.closed||result.lost||result.busy||!result.joined){voiceStop(false);voiceText(result.busy?'تماس در دستگاه دیگر':voiceIdle);return}
  voiceLastOK=performance.now();
  if(!result.peer){voiceClosePeer();voiceText('منتظر حریف… ×',true);return}
  if(!voicePC||voiceEpoch!==result.epoch){voiceCreatePeer(result.epoch);voiceText('در حال اتصال… ×',true)}
  const pc=voicePC,epoch=voiceEpoch;
  if(result.initiator&&!result.offer){
   if(pc.signalingState==='stable'){await pc.setLocalDescription(await pc.createOffer());await voiceWaitICE(pc)}
   if(run!==voiceRun||pc!==voicePC)return;
   if(pc.localDescription?.type==='offer')await voiceSignal(game,'offer',session,epoch,pc.localDescription.toJSON());
  }else if(!result.initiator&&result.offer&&!result.answer){
   if(!pc.remoteDescription)await pc.setRemoteDescription(result.offer);
   if(pc.signalingState==='have-remote-offer'){await pc.setLocalDescription(await pc.createAnswer());await voiceWaitICE(pc)}
   if(run!==voiceRun||pc!==voicePC)return;
   if(pc.localDescription?.type==='answer')await voiceSignal(game,'answer',session,epoch,pc.localDescription.toJSON());
  }else if(result.initiator&&result.answer&&pc.signalingState==='have-local-offer'){
   await pc.setRemoteDescription(result.answer);
  }
 }catch{
  if(run===voiceRun){voiceText('در حال اتصال… ×',true);if(performance.now()-voiceLastOK>10000){voiceStop();voiceText('🎙 تلاش دوباره')}}
 }finally{if(run===voiceRun)voiceBusy=false}
}
function updateVoice(){
 if(!voiceActive()){
  if(voiceSession||voiceJoining)voiceStop();showVoiceRequest(false);voiceGame=null;voiceJoin.hidden=true;return;
 }
 if(voiceGame!==remote.id){voiceStop();voiceGame=remote.id;voicePassiveAt=-Infinity}
 voiceJoin.hidden=false;
 if(chatMuted){
  if(voiceSession||voiceJoining||voicePC||voiceStream)voiceStop();
  voiceAudio.muted=true;voiceJoin.disabled=true;showVoiceRequest(false);voiceText('صوت مسدود است');return;
 }
 voiceAudio.muted=false;voiceJoin.disabled=false;
 if(!voiceSupported){voiceJoin.disabled=true;voiceText('تماس در دسترس نیست');return}
 if(!voiceSession&&!voiceJoining&&performance.now()-voicePassiveAt>3000){
  voicePassiveAt=performance.now();const game=voiceGame,run=voiceRun;
  void voiceSignal(game,'status').then(r=>{if(run===voiceRun&&!chatMuted&&game===voiceGame&&!voiceSession&&!voiceJoining&&voiceActive()){const requested=!!r.peer&&!r.closed;showVoiceRequest(requested);voiceText(requested?'🎙 پذیرش تماس حریف':voiceIdle)}}).catch(()=>{if(run===voiceRun&&game===voiceGame&&!voiceSession&&!voiceJoining)showVoiceRequest(false)});
 }
}
voiceJoin.title='ارتباط مستقیم صوتی؛ ممکن است نشانی IP برای طرف مقابل قابل مشاهده باشد.';
voiceJoin.onclick=async()=>{
 if(chatMuted||!voiceActive()||!voiceSupported)return;
 if(voiceSession||voiceJoining){
  if(voicePC?.connectionState==='connected'&&voiceAudio.paused&&voiceAudio.srcObject){
   try{await voiceAudio.play();if(!chatMuted&&voiceSession)voiceText('🔴 قطع تماس',true);return}catch{}
  }
  voiceStop();return;
 }
 showVoiceRequest(false);voiceJoining=true;const run=++voiceRun;voiceText('در حال اتصال… ×',true);
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
  if(run!==voiceRun||chatMuted||!voiceActive()){stream.getTracks().forEach(t=>t.stop());return}
  stream.getAudioTracks().forEach(t=>t.enabled=false);voiceStream=stream;
  voiceSession=crypto.randomUUID();voiceLastOK=performance.now();
  await voicePoll('join');
  if(run===voiceRun&&voiceSession)voiceTimer=setInterval(()=>{if(performance.now()-voiceLastOK>12000){voiceStop();return}void voicePoll()},1500);
 }catch{if(run===voiceRun){voiceStop();voiceText('🎙 اجازه میکروفون لازم است')}}
 finally{if(run===voiceRun)voiceJoining=false}
};
addEventListener('pagehide',()=>voiceStop());

// Separate opening dice: white uses the left half, black the right half.
const openingPads=[1,-1].map((seat,i)=>{
  const box=document.createElement('div');box.className='opening-pad opening-pad-'+i;box.hidden=true;
  const label=document.createElement('span');label.className='opening-label';
  const face=document.createElement('span');face.className='opening-face';face.hidden=true;
  const btn=document.createElement('button');btn.type='button';btn.className='gold opening-roll';
  btn.textContent='تاس بریز';
  btn.onclick=()=>{if(online){if(remote?.opening_pending&&remote.seat===seat&&!remote.opening_rolls?.[i])void roll()}else localOpeningRoll(seat)};
  box.append(label,face,btn);$('dice-pad').after(box);return {seat,box,label,face,btn}
});
function renderOpeningDice(){
  const pending=online?!!remote?.opening_pending&&remote.phase==='roll':s.opening;
  const values=openingReveal?.values??(online?s.opening_rolls:s.openingRolls);
  const split=pending||showingOpening();
  $('dice-pad').hidden=!!split;
  for(const [i,p] of openingPads.entries()){
    p.box.hidden=!split;if(!split)continue;
    const value=values?.[i]||0;
    p.label.textContent=online?(remote?.seat===p.seat?'شما':'حریف'):s.cpu?(p.seat===1?'شما':'کامپیوتر'):name(p.seat);
    p.face.hidden=!value;p.face.textContent=value?'⚀⚁⚂⚃⚄⚅'[value-1]:'';
    p.face.classList.remove('spent');
    p.btn.hidden=showingOpening()||!!value||!pending;
    p.btn.disabled=online?remote?.seat!==p.seat||sending||animating||clockEnd>0&&clockEnd<=performance.now():s.cpu&&p.seat===-1;
    p.btn.textContent=online&&remote?.seat!==p.seat||!online&&s.cpu&&p.seat===-1?'در انتظار تاس':'تاس بریز';
  }
  if(split)$('roll').hidden=true;
}
function render(){
  updateChat();updateVoice();
  tickClock();clearTimeout(timer);if(!online)try{localStorage.setItem('nard-v1',JSON.stringify(s));localStorage.setItem(s.cpu?'nard-cpu':'nard-local',JSON.stringify(s))}catch{}
  const singles=s.playing?legal(s.b,s.t,s.ds):[];
  const options=s.playing?combinedOptions(s.b,s.t,s.ds,selected,singles):[];
  const playable=!animating&&(online?remote?.phase==='move'&&!remote.tournament_waiting&&remote.seat===s.t&&!sending:!robot()&&!s.winner);
  renderBoard(s.b,options,playable&&s.playing);
  $('black').textContent=name(-1)+' · '+(s.cpu?'کامپیوتر':'بازیکن دوم');
  $('white').textContent=name(1)+' · '+(s.cpu?'شما':'بازیکن اول');
  $('turn').textContent=s.winner?'برد '+name(s.winner):s.opening?'تاس شروع':('نوبت '+name(s.t));
  $('msg').textContent=s.winner?'هر ۱۵ مهره خارج شد.':s.opening?(s.note||'برای هر بازیکن یک تاس می‌ریزی. تاس بزرگ‌تر شروع می‌کند.'):robot()?'کامپیوتر در حال بازی است.':s.playing?(selected===24?'مهرهٔ زده‌شده را وارد کن.':selected===null?'یک مهره انتخاب کن.':'مقصد روشن را لمس کن.'):(s.note||'برای شروع نوبت تاس بریز.');
  $('roll').hidden=s.playing||!!s.winner||robot();$('roll').textContent=s.opening?'تاس شروع':'تاس بریز';
  drawDice(s.rolled,s.ds,s.playing||!!(online&&pendingMove));
  const ix=side(s.t);$('bar').textContent='زده‌شده · '+fa(s.b.bar[ix]);$('bar').disabled=true;
  const out=playable&&options.some(m=>m.from===selected&&m.to===25);$('off').disabled=!out;$('off').className=out?'available':'';$('off').textContent='خروج مهره · '+fa(s.b.off[ix])+' / ۱۵';$('off').onclick=()=>choose(25,options);
  if(online){
    const waiting=!remote||remote.phase==='waiting'||remote.tournament_waiting;
    const ended=remote&&['left','done'].includes(remote.phase);
    $('settings').hidden=!!ended;$('settings').textContent=waiting?'لغو جست‌وجو':'ترک بازی';
    $('black').textContent=name(-1)+' · '+(remote?.seat===-1?'شما':'حریف');
    $('white').textContent=name(1)+' · '+(remote?.seat===1?'شما':'حریف');
    $('turn').textContent=waiting?'جست‌وجوی حریف':ended?(s.winner?'برد '+name(s.winner):'پایان بازی'):remote?.opening_pending?'تاس شروع':'نوبت '+name(s.t);
    $('msg').textContent=notice || (remote?.tournament_waiting?'منتظر ورود حریف به مسابقه تورنمنت…':waiting?'منتظر بازیکن دوم هستی…':ended?(remote.end_reason==='timeout'?(remote.winner===remote.seat?'زمان حریف تمام شد؛ شما برنده شدید.':'زمان شما تمام شد؛ باختید.'):remote.phase==='left'?'بازی با خروج بازیکن پایان یافت.':'هر ۱۵ مهره خارج شد.'):remote.seat!==s.t||pendingMove&&!s.playing?'منتظر حرکت حریف…':s.playing?(selected===null?'یک مهره انتخاب کن.':'مقصد روشن را لمس کن.'):'تاس بریز.');
    $('roll').hidden=remote?.phase!=='roll'||remote.seat!==s.t;
    $('roll').disabled=sending;
    if(remote?.opening_pending&&remote.phase==='roll')$('msg').textContent=notice||(remote.opening_rolls?.[side(remote.seat)]?'منتظر تاس حریف…':remote.opening_round>1?'تاس‌ها مساوی شد؛ دوباره تاس بریز.':'برای تعیین شروع‌کننده، تاس خودت را بریز.');
    if(!waiting&&!ended&&!remote.opening_pending&&remote.phase==='roll'&&remote.opening_rolls?.every(x=>x>0))$('msg').textContent=notice||(remote.seat===s.t?'شما شروع می‌کنی؛ دو تاس تازه بریز.':'حریف شروع می‌کند؛ منتظر تاس‌های جدید باش.');
    if(ended&&remote.end_reason==='opening_timeout')$('msg').textContent=!remote.winner?'هر دو بازنده شدند.':remote.winner===remote.seat?'حریف تاس نریخت؛ شما برنده شدید.':'تاس نریختی؛ باختی.';
    renderOpeningDice();
    showMatchResult();
    return;
  }
  renderOpeningDice();showMatchResult();
  if(showingOpening())return;
  if(s.opening&&s.cpu&&s.openingRolls?.[0]&&!s.openingRolls?.[1]&&!$('dialog').open)timer=setTimeout(()=>localOpeningRoll(-1),650);
  else if(robot()&&!s.winner&&!$('dialog').open)timer=setTimeout(()=>computer(singles),650);
}
$('roll').onclick=roll;$('settings').onclick=()=>{if(animating)return;clearTimeout(timer);$('dialog').showModal()};
$('cancel').onclick=()=>$('dialog').close();$('dialog').onclose=render;
for(const [id,cpu] of [['cpu',true],['local',false]])$(id).onclick=()=>{clearOpeningReveal();s=fresh(cpu);selected=null;$('dialog').close();render()};
async function accept(state,previousSource=null,exactMove=null,skipAnimation=false){
  if(remote && state.id===remote.id && state.version<remote.version)return;
  if(openingReveal&&remote?.id===state.id&&state.version>remote.version){
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,openingReveal.until-performance.now())));
    clearOpeningReveal();
  }else if(remote&&remote.id!==state.id)clearOpeningReveal();
  anchorClock(state);
  if(remote?.version!==state.version || remote?.id!==state.id)selected=null;
  if(!skipAnimation&&remote&&remote.id===state.id){
    if(remote.opening_pending&&state.version!==remote.version){playDiceSound()}
    else if(remote.phase==='roll'&&state.version!==remote.version&&['move','roll'].includes(state.phase)&&Array.isArray(state.rolled)){
      await animateDice(state.rolled);
    }
    let sequence=exactMove&&boardKey(apply(remote.b,remote.t,exactMove))===boardKey(state.b)?[exactMove]:inferMoves(remote,state);
    if(sequence.length)await animateSequence(remote.b,remote.t,sequence);
  }
  const before=remote;
  if(state.phase==='roll'&&state.opening_rolls?.length===2){
    if(!state.opening_pending&&state.opening_rolls.every(x=>x>0)&&(!before||before.id!==state.id||before.opening_pending)){
      revealOpening(state.opening_rolls);
    }else if(state.opening_pending&&before?.id===state.id&&state.opening_round>before.opening_round){
      const known=before.opening_rolls?.find(x=>x>0);
      const pair=state.rolled?.length===2&&state.rolled[0]===state.rolled[1]?state.rolled:known?[known,known]:null;
      if(pair)revealOpening(pair);
    }
  }
  remote=state;
  refreshMatchAvatars(state);
  s={...state,cpu:false,opening:!!state.opening_pending,playing:state.phase==='move'&&!state.tournament_waiting,note:''};
  if(previousSource!==null && s.playing && state.seat===s.t && legal(s.b,s.t,s.ds).some(m=>m.from===previousSource))selected=previousSource;
  render();
}
let matchBroadcast=null,broadcastReady=false,suspended=false;
let wantedVersion=-1,forceSync=false,syncFailed=false,syncAt=Infinity;
let broadcastSnapshot=null;
const broadcastBuffer=new Map();
function refreshBroadcastSnapshot(){
  for(const version of broadcastBuffer.keys())if(version<=(remote?.version??-1))broadcastBuffer.delete(version);
  broadcastSnapshot=[...broadcastBuffer.values()].sort((a,b)=>a.version-b.version)[0]||null;
}
function validSnapshot(state,version){
  return state&&state.id===matchId&&state.version===version&&Number.isSafeInteger(version)&&
    ['waiting','roll','move','done','left'].includes(state.phase)&&[1,-1].includes(state.t)&&
    Array.isArray(state.ds)&&Array.isArray(state.rolled)&&Array.isArray(state.b?.p)&&state.b.p.length===24&&
    Array.isArray(state.b.bar)&&state.b.bar.length===2&&Array.isArray(state.b.off)&&state.b.off.length===2&&
    Number.isFinite(Date.parse(state.server_now));
}
async function drainBroadcast(){
  if(suspended||finished()||sending||animating||pollInFlight||pendingMove||!remote||!broadcastSnapshot)return;
  const snapshot=broadcastSnapshot;broadcastBuffer.delete(snapshot.version);refreshBroadcastSnapshot();
  if(snapshot.version<=remote.version){continueSync();return}
  // The server sends a complete, committed snapshot. Seat is local to this recipient.
  // Never apply it while a local action or another animation is in progress.
  pollInFlight=true;
  const gap=snapshot.version>remote.version+1;
  try{
    notice='';syncFailed=false;
    await accept({...snapshot,seat:remote.seat},null,null,gap);
    if(finished()){stopMatchBroadcast();return}
  }catch{forceSync=true}
  finally{pollInFlight=false;continueSync()}
}

const finished=()=>!!remote&&['left','done'].includes(remote.phase);
function scheduleSync(delay=0){
  if(!online||!matchId||suspended||finished())return;
  const at=performance.now()+delay;
  if(pollTimer&&syncAt<=at)return;
  clearTimeout(pollTimer);syncAt=at;
  pollTimer=setTimeout(()=>{pollTimer=null;syncAt=Infinity;void sync()},delay);
}
function requestSync(){
  forceSync=true;
  if(!sending&&!animating&&!pollInFlight)scheduleSync(0);
}
function continueSync(){
  if(suspended||finished()||sending||animating||pollInFlight||pendingMove)return;
  refreshBroadcastSnapshot();
  if(broadcastSnapshot&&remote&&broadcastSnapshot.version>remote.version){void drainBroadcast();return}
  if(forceSync){scheduleSync(0);return}
  if(syncFailed){scheduleSync(2200);return}
  if(wantedVersion>(remote?.version??-1)){scheduleSync(180);return}
  // Only disconnected clients or tournament arrival use the old short polling.
  if(!broadcastReady||remote?.tournament_waiting){scheduleSync(2200);return}
  if(remote?.turn_deadline&&clockEnd>0&&clockEnd<=performance.now())scheduleSync(1000);
}
function startMatchBroadcast(){
  if(matchBroadcast||suspended||finished()||!matchId)return;
  matchBroadcast=listenMatchRevisions(matchId,(version,snapshot)=>{
    if(version===null){requestSync();return}
    wantedVersion=Math.max(wantedVersion,version);
    if(version<=(remote?.version??-1))return;
    if(validSnapshot(snapshot,version)){
      broadcastBuffer.set(version,snapshot);refreshBroadcastSnapshot();
      continueSync();
    }else if(!sending&&!animating&&!pollInFlight)scheduleSync(0);
  },ready=>{
    broadcastReady=ready;
    if(suspended||finished())return;
    // Catch up after subscribing/reconnecting: a message could have been missed
    // between the initial HTTP snapshot and the channel join.
    requestSync();
  });
}
function stopMatchBroadcast(){
  clearTimeout(pollTimer);pollTimer=null;syncAt=Infinity;
  matchBroadcast?.close();matchBroadcast=null;broadcastReady=false;broadcastSnapshot=null;broadcastBuffer.clear();
}
async function sync(){
  clearTimeout(pollTimer);pollTimer=null;syncAt=Infinity;
  if(suspended||finished())return;
  if(sending||pollInFlight||animating||pendingMove){forceSync=true;return}
  if(broadcastSnapshot&&remote&&broadcastSnapshot.version>remote.version&&!forceSync){void drainBroadcast();return}
  forceSync=false;pollInFlight=true;
  try{
    // Arrival is required once and while a tournament is waiting for its players.
    const action=!remote||remote.tournament_waiting?'arrive':'status';
    const state=await requestGame(action,{game_id:matchId});
    if(state?.id!==matchId)throw Error('Wrong match');
    syncFailed=false;
    if(!remote&&!sending){
      let saved;
      try{saved=JSON.parse(sessionStorage.getItem(pendingKey))}catch{}
      if(saved?.entries?.length&&saved.game===state.id&&saved.seat===state.seat){
        const matched=saved.entries.findIndex(entry=>samePosition(state,entry.expected));
        const entries=matched>=0?saved.entries.slice(matched+1):saved.entries;
        const rest={...saved,entries};
        const next=projectedQueue(state,rest);
        if(next){
          rememberMove(rest);await accept(state,null,null,true);
          renderProjection(next,null);startMatchBroadcast();
          if(pendingMove)void transmitPending(true);
          return;
        }
        rememberMove(null);
      }
    }
    if(state.phase==='waiting'){stopMatchBroadcast();location.replace('./?search');return}
    if(!sending&&!animating&&!pendingMove){
      if(notice||!remote||remote.id!==state.id||remote.version!==state.version){
        notice='';await accept(state);
      }else{anchorClock(state);tickClock();refreshMatchAvatars(state);updateVoice()}
      if(finished()){stopMatchBroadcast();return}
      startMatchBroadcast();
    }else forceSync=true;
  }catch{
    syncFailed=true;
    if(!sending&&!animating){notice='اتصال برقرار نشد. در حال تلاش دوباره…';$('msg').textContent=notice}
  }finally{pollInFlight=false;continueSync()}
}
const pendingKey='nard-pending-moves-v2:'+matchId;
let pendingMove=null,retrying=false,retryTimer=null,retryDelay=800;

function rememberMove(value){
  pendingMove=value&&value.entries.length?value:null;
  try{
    if(pendingMove)sessionStorage.setItem(pendingKey,JSON.stringify(pendingMove));
    else sessionStorage.removeItem(pendingKey);
  }catch{}
}
function projectMove(state,move){
  if(!state||state.phase!=='move'||state.tournament_waiting||state.t!==state.seat||
    !legal(state.b,state.t,state.ds).some(x=>x.from===move.from&&x.to===move.to&&x.d===move.d))return null;
  const b=apply(state.b,state.t,move),ds=remaining(state.ds,move.d);
  const won=b.off[side(state.t)]===15,complete=won||!legal(b,state.t,ds).length;
  return {...state,b,ds:complete&&!won?[]:ds,version:state.version+1,
    phase:won?'done':complete?'roll':'move',t:complete&&!won?-state.t:state.t,winner:won?state.t:state.winner};
}
function samePosition(a,b){
  return !!a&&!!b&&a.id===b.id&&a.version===b.version&&a.phase===b.phase&&a.t===b.t&&
    (a.winner??null)===(b.winner??null)&&boardKey(a.b)===boardKey(b.b)&&a.ds.join(',')===b.ds.join(',');
}
function projectedQueue(state,p){
  if(!p||p.game!==state.id||p.seat!==state.seat||!Array.isArray(p.entries)||p.entries.length>4)return null;
  let next=state;
  for(const entry of p.entries){
    if(entry.revision!==next.version)return null;
    const projected=projectMove(next,entry.move);
    if(!samePosition(projected,entry.expected))return null;
    next=projected;
  }
  return next;
}
function renderProjection(state,previousSource=selected){
  // The committed remote state remains separate from the predicted local board.
  s={...state,cpu:false,opening:false,playing:state.phase==='move'&&!state.tournament_waiting,note:''};
  selected=s.playing&&s.seat===s.t&&previousSource!==null&&legal(s.b,s.t,s.ds).some(m=>m.from===previousSource)?previousSource:null;
  render();
}
function reconcileQueue(state,rejected=false){
  if(!state||state.id!==matchId||remote&&state.version<remote.version)return false;
  const p=pendingMove,oldRemote=remote,oldSelected=selected;
  let accepted=false,remainingEntries=p?.entries||[];
  if(p){
    const matched=p.entries.findIndex(entry=>samePosition(state,entry.expected));
    if(matched>=0){accepted=true;remainingEntries=p.entries.slice(matched+1)}
    else if(!rejected&&oldRemote&&samePosition(state,oldRemote)){
      anchorClock(state);return false;
    }else remainingEntries=[];
  }
  let rest=remainingEntries.length?{...p,entries:remainingEntries}:null;
  let prediction=rest?projectedQueue(state,rest):state;
  if(!prediction){rest=null;prediction=state}
  rememberMove(rest);
  remote=state;anchorClock(state);refreshMatchAvatars(state);
  notice=p&&!accepted?'وضعیت بازی تغییر کرد؛ تخته با سرور هماهنگ شد.':'';
  // A routine acknowledgement must not rebuild the board and cancel a player's second tap.
  const playing=prediction.phase==='move'&&!prediction.tournament_waiting;
  const unchanged=boardKey(s.b)===boardKey(prediction.b)&&s.ds.join(',')===prediction.ds.join(',')&&
    s.t===prediction.t&&s.playing===playing&&oldRemote?.phase===state.phase&&oldRemote?.t===state.t;
  if(accepted&&unchanged){
    s={...prediction,cpu:false,opening:false,playing,note:''};tickClock();
  }else renderProjection(prediction,oldSelected);
  if(finished())stopMatchBroadcast();
  return accepted;
}
async function waitForAnimation(){
  while(animating)await new Promise(resolve=>setTimeout(resolve,16));
}
async function transmitPending(checkFirst=false){
  if(!pendingMove||retrying||suspended)return;
  retrying=true;clearTimeout(retryTimer);retryTimer=null;
  try{
    if(checkFirst){
      const state=await requestGame('status',{game_id:matchId});
      await waitForAnimation();
      reconcileQueue(state);
    }
    while(pendingMove&&!suspended){
      const head=pendingMove.entries[0];
      // Requests are serialized in revision order, but local input is never locked by this loop.
      const state=await requestGame('move',{game_id:matchId,revision:head.revision,
        source_point:head.move.from,target_point:head.move.to,die:head.move.d});
      await waitForAnimation();
      if(state.id!==matchId||state.version<=head.revision)throw Error('Unconfirmed move');
      reconcileQueue(state);
      retryDelay=800;
    }
  }catch(error){
    if(pendingMove){
      if(error.status>=400&&error.status<500&&![401,408,409,425,429].includes(error.status)){
        try{
          const state=await requestGame('status',{game_id:matchId});await waitForAnimation();
          reconcileQueue(state,true);
        }catch{}
      }
      if(pendingMove){
        notice='حرکت در انتظار اتصال به سرور…';$('msg').textContent=notice;
        retryTimer=setTimeout(()=>{retryTimer=null;void transmitPending(true)},retryDelay);
        retryDelay=Math.min(retryDelay*2,6000);
      }
    }
  }finally{
    retrying=false;
    if(pendingMove&&!retryTimer&&!suspended)void transmitPending();
    else if(!pendingMove)continueSync();
  }
}
function resumePending(){
  if(pendingMove&&!retrying&&!suspended){clearTimeout(retryTimer);retryTimer=null;void transmitPending(true)}
}
addEventListener('online',resumePending);
async function sendMoveOptimistically(extra){
  return sendMovesOptimistically([{from:extra.source_point,to:extra.target_point,d:extra.die}]);
}
async function sendMovesOptimistically(sequence){
  if(!remote||sending||animating||!s.playing||s.seat!==s.t||!sequence.length)return;
  let base=pendingMove?projectedQueue(remote,pendingMove):remote;
  const p=pendingMove||{game:remote.id,seat:remote.seat,entries:[]};
  const entries=[...p.entries];
  for(const move of sequence){
    const next=projectMove(base,move);
    if(!next)return;
    entries.push({revision:base.version,move,expected:next});base=next;
  }
  if(entries.length>4)return;
  const first=!pendingMove;
  rememberMove({...p,entries});
  if(first)retryDelay=800;
  // Enqueue the submoves together locally, send/validate each revision independently.
  const animation=animateSequence(s.b,s.t,sequence);
  if(!retryTimer)void transmitPending();
  await animation;
  const prediction=pendingMove?projectedQueue(remote,pendingMove):remote;
  if(prediction){notice='';renderProjection(prediction,null)}
}
async function sendAction(action,extra={}){
  if(action==='move')return sendMoveOptimistically(extra);
  if(!remote||pendingMove||remote.tournament_waiting&&action!=='leave'||sending||animating)return;
  sending=true;render();
  try{
    const state=await requestGame(action,{game_id:remote.id,revision:remote.version,...extra});
    notice='';await accept(state);
  }catch{notice='درخواست ثبت نشد. اتصال و نوبت را بررسی کن.';forceSync=true}
  finally{sending=false;render();if(finished())stopMatchBroadcast();else continueSync()}
}
if(online){
  s=fresh(false);
  $('settings').onclick=async()=>{
    if(animating||sending||pendingMove)return;
    if(remote&&['done','left'].includes(remote.phase)){location.assign('./');return}
    if(remote && remote.phase!=='waiting' && !confirm('از مسابقه خارج شوی؟ برد به حریف می‌رسد.'))return;
    if(remote){await sendAction('leave');if(remote.winner||remote.phase!=='left')return}
    location.assign('./');
  };
  if(matchId){
    void sync();
    // Voice invitations have their own status RPC and must not depend on game polling.
    setInterval(()=>{if(!document.hidden&&!suspended)updateVoice()},4000);
    addEventListener('offline',()=>{matchBroadcast?.pause();if(!finished())requestSync()});
    addEventListener('online',()=>{if(!suspended&&!finished()){matchBroadcast?.resume();requestSync()}});
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden&&!suspended&&!finished()){matchBroadcast?.resume();requestSync()}
    });
    addEventListener('pagehide',()=>{
      suspended=true;clearTimeout(pollTimer);pollTimer=null;syncAt=Infinity;matchBroadcast?.pause();
    });
    addEventListener('pageshow',()=>{
      if(!suspended)return;
      suspended=false;
      if(!finished()){matchBroadcast?.resume();resumePending();requestSync()}
    });
  }else location.replace('./?search');
}
render();
