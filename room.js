import {lobbyRequest} from './network.js';
import {initVoice,updateVoice,leaveVoice} from './room-voice.js';
const $=id=>document.getElementById(id);
let state=null,busy=false,leaving=false,everJoined=new URLSearchParams(location.search).has('return'),anchor=0,server=0,expires=0,chatKey='',membersKey='';
const status=t=>{$('room-status').textContent=t};
initVoice(status);
function goGame(id){if(leaving)return;leaving=true;void leaveVoice(false);location.replace('board.html?online&match='+encodeURIComponent(id))}
function render(s){
 if(leaving)return;
 state=s;
 if(s.phase!=='lobby'){if(everJoined){leaving=true;void leaveVoice(false);location.replace('./?roomclosed=1');return}$('room-entry').hidden=false;$('room-live').hidden=true;return}
 everJoined=true;
 if(s.game_id){goGame(s.game_id);return}
 $('room-entry').hidden=true;$('room-live').hidden=false;
 $('room-count').textContent=s.members.length+' / 8';$('room-code').textContent=s.invite;
 $('room-start').textContent=s.queued?'لغو انتظار حریف':'شروع بازی';
 const me=s.members.find(m=>m.id===s.me);
 $('room-start').disabled=!!me?.playing;
 server=Date.parse(s.server_now);expires=Date.parse(s.expires_at);anchor=performance.now();
 const mk=JSON.stringify(s.members);if(mk!==membersKey){membersKey=mk;const root=$('room-members');root.replaceChildren();for(let i=0;i<8;i++){const m=s.members[i];const card=document.createElement('div');card.className='room-member'+(!m?' empty':m.id===s.me?' self':'');const name=document.createElement('b');name.dir='auto';name.textContent=m?m.name+(m.id===s.me?' (شما)':''):'جای خالی';const detail=document.createElement('small');detail.textContent=m?(m.playing?'در حال بازی':m.queued?'آماده بازی':'در لابی')+(m.voice?' · 🎧':''):'منتظر دوست';card.append(name,detail);root.append(card)}}
 const ck=JSON.stringify(s.messages);if(ck!==chatKey){chatKey=ck;const root=$('room-chat'),near=root.scrollHeight-root.scrollTop-root.clientHeight<60;root.replaceChildren();for(const m of s.messages){const el=document.createElement('div');el.className='room-message'+(m.self?' self':'');const name=document.createElement('b');name.textContent=m.name;const body=document.createElement('span');body.dir='auto';body.textContent=m.body;el.append(name,body);root.append(el)}if(near)root.scrollTop=root.scrollHeight}
 updateVoice(s);tick();
}
async function request(action='status',args={}){
 if(leaving)return false;if(busy){if(action==='status')return false;for(let i=0;i<80&&busy&&!leaving;i++)await new Promise(r=>setTimeout(r,100));if(busy||leaving)return false;}busy=true;try{const s=await lobbyRequest(action,args);render(s);if(action!=='status')status('');return true}catch(e){status(e.message);return false}finally{busy=false}
}
function tick(){if(state?.phase!=='lobby')return;const sec=Math.max(0,Math.ceil((expires-server-(performance.now()-anchor))/1000));$('room-expiry').textContent=state.members.some(m=>m.playing)?'مسابقه در حال برگزاری است.':'زمان باقی‌مانده بدون بازی: '+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')}
$('room-create').onclick=()=>request('create');
$('room-join').onsubmit=e=>{e.preventDefault();request('join',{invite_code:$('invite-input').value.trim()})};
$('room-start').onclick=()=>request(state?.queued?'stop':'start');
$('room-leave').onclick=async()=>{if(leaving)return;await leaveVoice();if(await request('leave')){leaving=true;location.replace('./')}};
$('room-home').onclick=e=>{if(state?.phase==='lobby'){e.preventDefault();$('room-leave').click()}};
$('chat-form').onsubmit=async e=>{e.preventDefault();const input=$('chat-input'),value=input.value.trim();if(!value)return;if(await request('chat',{message:value})&&input.value.trim()===value)input.value=''};
async function copy(value){try{await navigator.clipboard.writeText(value);status('کپی شد.')}catch{status('کد نمایش‌داده‌شده را دستی کپی کن.')}}
$('room-copy').onclick=()=>state?.invite&&copy(state.invite);
$('room-share').onclick=()=>{if(!state?.invite)return;const url=new URL('room.html',location.href);url.searchParams.set('invite',state.invite);copy(url.href)};
const invite=new URLSearchParams(location.search).get('invite');if(invite)$('invite-input').value=invite;
request();setInterval(()=>request(),1800);setInterval(tick,250);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)request()});
