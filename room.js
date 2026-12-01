import {lobbyRequest,publicLobbies,lobbyAvatars,roomPrice,tokenWallet} from './network.js';
import {initVoice,updateVoice,leaveVoice} from './room-voice.js';
const $=id=>document.getElementById(id);
let state=null,busy=false,leaving=false,everJoined=new URLSearchParams(location.search).has('return'),anchor=0,server=0,expires=0,chatKey='',membersKey='';
const status=t=>{$('room-status').textContent=t};
initVoice(status);
const payment=$('payment-dialog');let pendingPayment=null,paymentEpoch=0,paying=false;
const tokens=n=>String(n).replace(/[0-9]/g,x=>'۰۱۲۳۴۵۶۷۸۹'[Number(x)])+' توکن';
async function refreshRoomPrice(){try{$('room-price').textContent=tokens(await roomPrice())}catch{$('room-price').textContent='نامشخص'}}
async function openPayment(action,name=''){
 if(paying||payment.open)return;
 const e=++paymentEpoch;pendingPayment={action,name,price:null};
 $('payment-type').textContent=action==='create_public'?'اتاق عمومی · '+name:'اتاق خصوصی';
 $('payment-price').textContent='—';$('payment-balance').textContent='—';$('payment-status').textContent='در حال دریافت موجودی…';$('payment-confirm').disabled=true;
 payment.showModal();
 try{
  const w=await tokenWallet();if(e!==paymentEpoch||!payment.open)return;
  pendingPayment.price=w.room_price;$('payment-price').textContent=tokens(w.room_price);$('payment-balance').textContent=tokens(w.balance);$('room-price').textContent=tokens(w.room_price);
  const enough=Number(w.balance)>=Number(w.room_price);
  $('payment-status').textContent=enough?'':'موجودی توکن کافی نیست.';$('payment-confirm').disabled=!enough;
 }catch(err){if(e===paymentEpoch&&payment.open)$('payment-status').textContent=err.message}
}
$('payment-cancel').onclick=()=>{if(!paying)payment.close()};
payment.addEventListener('cancel',e=>{if(paying)e.preventDefault()});
payment.addEventListener('close',()=>{++paymentEpoch;pendingPayment=null});
$('payment-confirm').onclick=async()=>{
 if(!pendingPayment||pendingPayment.price===null||paying)return;
 const p=pendingPayment;paying=true;$('payment-confirm').disabled=true;$('payment-cancel').disabled=true;$('payment-status').textContent='در حال ساخت اتاق…';
 try{
  const ok=await request(p.action,{invite_code:String(p.price),...(p.action==='create_public'?{message:p.name}:{})});
  if(ok&&state?.phase==='lobby'){payment.close()}else{
   $('payment-status').textContent=$('room-status').textContent||'ساخت اتاق انجام نشد.';
   try{const w=await tokenWallet();if(payment.open){p.price=w.room_price;$('payment-price').textContent=tokens(w.room_price);$('payment-balance').textContent=tokens(w.balance);$('room-price').textContent=tokens(w.room_price);$('payment-confirm').disabled=Number(w.balance)<Number(w.room_price)}}catch{}
  }
 }finally{paying=false;$('payment-cancel').disabled=false}
};

const kickDialog=$('kick-dialog');let kickTarget=null;
function openKickDialog(member){
 if(state?.phase!=='lobby'||state.owner_id!==state.me||member.id===state.me||kickDialog.open)return;
 kickTarget={id:member.id,room:state.id};$('kick-name').textContent=member.name||'این بازیکن';kickDialog.showModal();
}
$('kick-cancel').onclick=()=>kickDialog.close();
kickDialog.addEventListener('close',()=>{kickTarget=null});
$('kick-confirm').onclick=()=>{
 const target=kickTarget;
 kickDialog.close();
 if(target&&state?.phase==='lobby'&&state.id===target.room&&state.owner_id===state.me&&state.members.some(m=>m.id===target.id))void request('kick',{peer_id:target.id});
};

let avatars={},avatarKey='',avatarBusy=false,avatarAt=0,avatarAttemptAt=-Infinity,avatarRetryMs=6000;
function paintAvatars(){for(const node of document.querySelectorAll('#room-members [data-avatar-id]')){const value=avatars[node.dataset.avatarId];let img=node.querySelector('img');if(value){if(!img){img=document.createElement('img');img.alt='';node.append(img)}if(img.dataset.value!==value){img.src='data:image/jpeg;base64,'+value;img.dataset.value=value}}else img?.remove()}}
async function refreshAvatars(s){const key=s.id+':'+s.members.map(m=>m.id).join(',');if(avatarBusy||performance.now()-avatarAttemptAt<avatarRetryMs||(key===avatarKey&&performance.now()-avatarAt<60000))return;avatarBusy=true;avatarAttemptAt=performance.now();try{const next=await lobbyAvatars(s.id);if(state?.id!==s.id)return;avatars=next;avatarKey=key;avatarAt=performance.now();avatarRetryMs=6000;paintAvatars()}catch{avatarRetryMs=Math.min(60000,avatarRetryMs*2)}finally{avatarBusy=false}}
$('voice-policy').onclick=()=>{if(state?.phase!=='lobby'||state.owner_id!==state.me)return;void request(state.voice_enabled?'voice_disable':'voice_enable')};
const DIRECTORY_AUTO_MS=60000,DIRECTORY_MANUAL_MS=3000;
let directoryBusy=false,directoryKey=null,directoryAt=-Infinity;
async function refreshDirectory(manual=false){
 if(directoryBusy||leaving||state?.phase==='lobby'||document.hidden)return;
 const now=performance.now();
 if(now-directoryAt<(manual===true?DIRECTORY_MANUAL_MS:DIRECTORY_AUTO_MS))return;
 directoryAt=now;directoryBusy=true;
 const refreshButton=$('directory-refresh');
 refreshButton.disabled=true;
 try{
  const rooms=await publicLobbies();
  if(leaving||state?.phase==='lobby')return;
  const key=JSON.stringify(rooms);if(key===directoryKey)return;directoryKey=key;
  const root=$('public-rooms');root.replaceChildren();
  if(!rooms.length){const empty=document.createElement('p');empty.className='room-caption';empty.textContent='فعلاً اتاق عمومی فعالی وجود ندارد.';root.append(empty);return}
  for(const room of rooms){
   const row=document.createElement('div');row.className='public-room-row';
   const info=document.createElement('div');info.className='public-room-info';
   const title=document.createElement('b');title.dir='auto';title.textContent=room.name;
   const details=document.createElement('small');details.textContent=room.count+' از ۸ نفر'+(room.playing?' · بازی در جریان':' · در لابی');
   const capacity=document.createElement('div');capacity.className='public-room-capacity';const fill=document.createElement('i');fill.style.width=Math.min(100,room.count/8*100)+'%';capacity.append(fill);info.append(title,details,capacity);
   const button=document.createElement('button');button.type='button';button.className='gold';button.disabled=room.count>=8;button.textContent=button.disabled?'تکمیل':'ورود';
   button.onclick=()=>request('join_public',{invite_code:room.id});row.append(info,button);root.append(row);
  }
 }catch(e){if(directoryKey===null){$('public-rooms').textContent=e.message;}}finally{directoryBusy=false;setTimeout(()=>{if(!directoryBusy)refreshButton.disabled=false},Math.max(0,DIRECTORY_MANUAL_MS-(performance.now()-directoryAt)))}
}
$('room-public-toggle').onclick=()=>{$('room-public-form').hidden=!$('room-public-form').hidden;if(!$('room-public-form').hidden)$('room-name').focus()};
$('room-public-form').onsubmit=e=>{e.preventDefault();openPayment('create_public',$('room-name').value.trim())};
$('directory-refresh').onclick=()=>void refreshDirectory(true);
$('room-publish-toggle').onclick=()=>{const f=$('room-publish-form');f.hidden=!f.hidden;if(!f.hidden)$('room-publish-name').focus()};
$('room-publish-form').onsubmit=e=>{e.preventDefault();if(state?.owner_id!==state?.me||state?.is_public)return;void request('publish',{message:$('room-publish-name').value.trim()})};
function goGame(id){if(leaving)return;leaving=true;void leaveVoice(false);location.replace('board.html?online&match='+encodeURIComponent(id))}
function render(s){
 if(leaving)return;
 state=s;
 if(s.phase!=='lobby'){if(everJoined){leaving=true;void leaveVoice(false);location.replace(s.kicked?'./?roomclosed=1&kicked=1':'./?roomclosed=1');return}$('room-entry').hidden=false;$('room-directory').hidden=false;$('room-live').hidden=true;void refreshDirectory();return}
 everJoined=true;document.querySelector('.room-page').classList.add('in-room');
 if(s.game_id){goGame(s.game_id);return}
 $('room-entry').hidden=true;$('room-directory').hidden=true;$('room-live').hidden=false;
 $('room-title').textContent=s.is_public?s.name:'لابی خصوصی';$('private-invite').hidden=!!s.is_public;
 const canPublish=s.owner_id===s.me&&!s.is_public;$('room-publish-controls').hidden=!canPublish;if(!canPublish)$('room-publish-form').hidden=true;
 $('room-count').textContent=s.members.length+' / 8';$('room-code').textContent=s.invite||'';
 $('room-start').textContent=s.queued?'لغو انتظار حریف':'شروع بازی';
 const me=s.members.find(m=>m.id===s.me);
 $('room-start').disabled=!!me?.playing;
 server=Date.parse(s.server_now);expires=Date.parse(s.expires_at);anchor=performance.now();
 const mk=JSON.stringify([s.members,s.owner_id,s.me]);if(mk!==membersKey){
  membersKey=mk;const root=$('room-members');root.replaceChildren();
  for(let i=0;i<8;i++){
   const m=s.members[i],card=document.createElement('div');card.className='room-member'+(!m?' empty':m.id===s.me?' self':'');
   const face=document.createElement('div');face.className='member-avatar';face.textContent=m?Array.from(m.name||'?')[0]:'+';if(m)face.dataset.avatarId=m.id;
   const name=document.createElement('b');name.dir='auto';name.textContent=m?m.name:'جای خالی';name.title=name.textContent;
   const detail=document.createElement('small');detail.textContent=m?(m.id===s.owner_id?'👑 میزبان':m.playing?'در بازی':m.queued?'آماده':'در لابی'):'';
   card.append(face,name,detail);
   if(m&&m.voice){const mark=document.createElement('span');mark.className='member-indicator';mark.textContent='♪';mark.title='متصل به صدا';card.append(mark)}
   if(m&&s.owner_id===s.me&&m.id!==s.me){const kick=document.createElement('button');kick.type='button';kick.className='member-kick';kick.textContent='×';kick.title='اخراج '+m.name;kick.setAttribute('aria-label',kick.title);kick.onclick=()=>openKickDialog(m);card.append(kick)}
   root.append(card)
  }paintAvatars()
 }void refreshAvatars(s);
 const ck=JSON.stringify(s.messages);if(ck!==chatKey){chatKey=ck;const root=$('room-chat'),near=root.scrollHeight-root.scrollTop-root.clientHeight<60;root.replaceChildren();for(const m of s.messages){const el=document.createElement('div');el.className='room-message'+(m.self?' self':'');const name=document.createElement('b');name.textContent=m.name;const body=document.createElement('span');body.dir='auto';body.textContent=m.body;el.append(name,body);root.append(el)}if(near)root.scrollTop=root.scrollHeight}
 const voicePolicy=$('voice-policy');voicePolicy.hidden=s.owner_id!==s.me;voicePolicy.textContent=s.voice_enabled?'قطع گفتگوی صوتی':'روشن کردن گفتگوی صوتی';voicePolicy.setAttribute('aria-pressed',String(!!s.voice_enabled));
 updateVoice(s);tick();
}
async function request(action='status',args={}){
 if(leaving)return false;if(busy){if(action==='status')return false;for(let i=0;i<80&&busy&&!leaving;i++)await new Promise(r=>setTimeout(r,100));if(busy||leaving)return false;}busy=true;try{const s=await lobbyRequest(action,args);render(s);if(action!=='status')status('');return true}catch(e){status(e.message);return false}finally{busy=false}
}
function tick(){if(state?.phase!=='lobby')return;const now=server+(performance.now()-anchor),hard=Date.parse(state.hard_expires_at),playing=state.members.some(m=>m.playing);const seconds=deadline=>Math.max(0,Math.ceil((deadline-now)/1000));const fmt=sec=>Math.floor(sec/3600)+':'+String(Math.floor(sec/60)%60).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');const life=Number.isFinite(hard)?' | عمر باقی‌مانده اتاق: '+fmt(seconds(hard)):'';$('room-expiry').textContent=(playing?'مسابقه در حال برگزاری است.':'زمان باقی‌مانده بدون بازی: '+fmt(seconds(expires)))+life;if(Number.isFinite(hard)&&now>=hard&&!busy&&!leaving)void request('status')}
$('room-create').onclick=()=>openPayment('create');
$('room-join').onsubmit=e=>{e.preventDefault();request('join',{invite_code:$('invite-input').value.trim()})};
$('room-start').onclick=()=>request(state?.queued?'stop':'start');
$('room-leave').onclick=async()=>{if(leaving)return;await leaveVoice();if(await request('leave')){leaving=true;location.replace('./')}};
$('room-home').onclick=e=>{if(state?.phase==='lobby'){e.preventDefault();$('room-leave').click()}};
$('chat-form').onsubmit=async e=>{e.preventDefault();const input=$('chat-input'),value=input.value.trim();if(!value)return;if(await request('chat',{message:value})&&input.value.trim()===value)input.value=''};
async function copy(value){try{await navigator.clipboard.writeText(value);status('کپی شد.')}catch{status('کد نمایش‌داده‌شده را دستی کپی کن.')}}
$('room-copy').onclick=()=>state?.invite&&copy(state.invite);
$('room-share').onclick=()=>{if(!state?.invite)return;const base=location.origin==='https://appassets.androidplatform.net'?'https://navidyousefi166-maker.github.io/kingsfall-nard/':location.href;const url=new URL('room.html',base);url.searchParams.set('invite',state.invite);copy(url.href)};
const invite=new URLSearchParams(location.search).get('invite');if(invite)$('invite-input').value=invite;
request();refreshRoomPrice();refreshDirectory();setInterval(refreshDirectory,60000);setInterval(()=>request(),1800);setInterval(tick,250);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)request()});
