import {lobbyRequest} from './network.js';
const $=id=>document.getElementById(id);
let stream=null,session=null,locked=false,held=false,pointer=null,downY=0,downAt=0,epoch=0,peers=new Map(),myId=null,starting=false,roomEnabled=false,micPending=false,allowedAt=0,retryAt=0,problem='',lastStatusAt=0,playBlocked=false;
const supported=()=>!!(window.RTCPeerConnection&&crypto.randomUUID);
function paint(){
 const talking=roomEnabled&&!!session&&!!stream&&(held||locked);
 for(const t of stream?.getAudioTracks()||[])t.enabled=talking;
 const btn=$('ptt');btn.hidden=!roomEnabled;btn.disabled=!roomEnabled||!supported();btn.classList.toggle('talking',talking);btn.classList.toggle('locked',locked);btn.setAttribute('aria-pressed',String(talking));$('ptt-stop').hidden=!locked||!roomEnabled;
 $('voice-state').textContent=!roomEnabled?'گفتگوی صوتی توسط مدیر بسته است':!supported()?'مرورگر از گفتگوی صوتی پشتیبانی نمی‌کند':micPending?'در انتظار اجازه میکروفون…':locked&&talking?'میکروفون دائم روشن':talking?'در حال ارسال صدا':problem||(!session||starting?'در حال اتصال صوتی…':playBlocked?'برای پخش صدا یک بار صفحه را لمس کن':'گفتگوی صوتی روشن · شنونده');
}
function release(){held=false;pointer=null;paint()}
function mute(){locked=false;release()}
function closePeer(id){const p=peers.get(id);if(!p)return;peers.delete(id);p.pc.close();p.audio.remove()}
function clearLocal(){++epoch;mute();session=null;myId=null;starting=false;micPending=false;for(const id of [...peers.keys()])closePeer(id);for(const t of stream?.getTracks()||[])t.stop();stream=null;playBlocked=false;paint()}
export async function leaveVoice(notify=true){const had=!!session;roomEnabled=false;clearLocal();if(had&&notify)try{await lobbyRequest('voice_off')}catch{}}
function gather(pc){if(pc.iceGatheringState==='complete')return Promise.resolve();return new Promise(resolve=>{let timer;const done=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve()};const check=()=>{if(pc.iceGatheringState==='complete')done()};pc.addEventListener('icegatheringstatechange',check);timer=setTimeout(done,5000)})}
function active(p){return roomEnabled&&session&&p.local===session&&peers.get(p.id)===p}
async function signal(p){await gather(p.pc);if(!active(p))return;const d=p.pc.localDescription;if(d)await lobbyRequest('signal',{voice_id:p.local,peer_id:p.id,peer_session:p.remote,sdp:{type:d.type,sdp:d.sdp}})}
async function attachTrack(p){if(!active(p)||!p.sender)return;const t=stream?.getAudioTracks()[0]||null;if(p.sender.track!==t)await p.sender.replaceTrack(t)}
function peer(id,remote){
 const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun.cloudflare.com:3478'}]});
 const audio=document.createElement('audio');audio.autoplay=true;audio.playsInline=true;$('room-audio').append(audio);
 const p={id,remote,local:session,pc,audio,busy:false,last:null,sender:null};peers.set(id,p);
 if(myId<id)p.sender=pc.addTransceiver('audio',{direction:'sendrecv'}).sender;
 pc.ontrack=e=>{audio.srcObject=e.streams[0]||new MediaStream([e.track]);audio.play().catch(()=>{playBlocked=true;paint()})};
 pc.onconnectionstatechange=()=>{if(active(p)&&pc.connectionState==='failed'){problem='اتصال صوتی بعضی اعضا برقرار نشد';paint()}};
 return p;
}
async function negotiate(p,incoming){
 if(!active(p)||p.busy)return;p.busy=true;
 try{const pc=p.pc;
  if(myId<p.id){
   if(pc.signalingState==='stable'&&!pc.localDescription){await attachTrack(p);await pc.setLocalDescription(await pc.createOffer());await signal(p)}
   else if(incoming?.type==='answer'&&pc.signalingState==='have-local-offer'){await pc.setRemoteDescription(incoming)}
  }else if(incoming?.type==='offer'&&pc.signalingState==='stable'&&p.last!==incoming.sdp){
   await pc.setRemoteDescription(incoming);
   const trans=pc.getTransceivers().find(t=>t.receiver.track.kind==='audio');
   if(!trans)throw Error('Missing audio transceiver');trans.direction='sendrecv';p.sender=trans.sender;await attachTrack(p);
   await pc.setLocalDescription(await pc.createAnswer());await signal(p);p.last=incoming.sdp;
  }
 }catch{if(active(p))closePeer(p.id)}finally{p.busy=false}
}
function connect(data){
 if(starting||session||!roomEnabled||!supported()||performance.now()<retryAt)return;
 starting=true;problem='';const e=++epoch;session=crypto.randomUUID();myId=data.me;paint();
 void lobbyRequest('voice_on',{voice_id:session}).then(next=>{
  if(e!==epoch)return;
  starting=false;allowedAt=performance.now()+4000;
  if(!next.voice_enabled||next.phase!=='lobby'){roomEnabled=false;clearLocal();return}
  updateVoice(next);
 }).catch(()=>{if(e!==epoch)return;starting=false;session=null;retryAt=performance.now()+4000;problem='اتصال صوتی برقرار نشد؛ تلاش مجدد…';paint()});
}
export function updateVoice(data){
 lastStatusAt=performance.now();
 const on=data.phase==='lobby'&&data.voice_enabled===true&&!data.game_id;
 if(!on){if(roomEnabled||session||starting||stream){roomEnabled=false;clearLocal()}else paint();return}
 roomEnabled=true;myId=data.me;
 if(!session){connect(data);paint();return}
 if(starting){paint();return}
 const own=data.members.find(m=>m.id===myId);
 if(!own||own.voice!==session){
  if(performance.now()<allowedAt)return;
  clearLocal();connect(data);return;
 }
 const live=new Map(data.members.filter(m=>m.id!==myId&&m.voice&&!m.playing).map(m=>[m.id,m.voice]));
 for(const [id,p] of peers)if(live.get(id)!==p.remote)closePeer(id);
 for(const [id,remote] of live){const p=peers.get(id)||peer(id,remote);const incoming=data.signals.find(s=>s.sender===id&&s.session===remote)?.description;void negotiate(p,incoming)}
 paint();
}
async function ensureMic(){
 if(stream||micPending||!roomEnabled)return;
 if(!navigator.mediaDevices?.getUserMedia){problem='میکروفون در این مرورگر در دسترس نیست';release();return}
 micPending=true;problem='';const e=epoch;paint();
 try{
  const mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
  for(const t of mic.getAudioTracks())t.enabled=false;
  if(e!==epoch||!roomEnabled){mic.getTracks().forEach(t=>t.stop());return}
  stream=mic;for(const p of peers.values())void attachTrack(p).catch(()=>{});problem='';
 }catch{if(e===epoch){locked=false;held=false;pointer=null;problem='اجازه میکروفون داده نشد؛ همچنان شنونده هستی'}}
 finally{if(e===epoch){micPending=false;paint()}}
}
export function initVoice(onError){
 $('ptt-stop').onclick=mute;
 const btn=$('ptt');btn.addEventListener('contextmenu',e=>e.preventDefault());
 btn.addEventListener('pointerdown',e=>{if(!roomEnabled||!supported()||locked||pointer!==null||e.button!==0)return;e.preventDefault();pointer=e.pointerId;downY=e.clientY;downAt=performance.now();held=true;try{btn.setPointerCapture(pointer)}catch{}paint();void ensureMic()});
 btn.addEventListener('pointermove',e=>{if(e.pointerId!==pointer||!held||locked)return;if(downY-e.clientY>=65&&performance.now()-downAt>=300){locked=true;held=false;paint();navigator.vibrate?.(35)}});
 btn.addEventListener('pointerup',e=>{if(e.pointerId===pointer)release()});
 btn.addEventListener('pointercancel',e=>{if(e.pointerId===pointer)release()});btn.addEventListener('lostpointercapture',e=>{if(e.pointerId===pointer)release()});
 btn.addEventListener('keydown',e=>{if([' ','Enter'].includes(e.key)&&roomEnabled&&!locked){e.preventDefault();held=true;paint();void ensureMic()}});
 btn.addEventListener('keyup',e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();release()}});
 btn.addEventListener('blur',release);window.addEventListener('blur',release);document.addEventListener('visibilitychange',()=>{if(document.hidden)mute()});
 window.addEventListener('pagehide',()=>{void leaveVoice(false)});
 document.addEventListener('pointerdown',()=>{for(const p of peers.values())p.audio.play().then(()=>{playBlocked=false;paint()}).catch(()=>{})});
 setInterval(()=>{if(roomEnabled&&performance.now()-lastStatusAt>12000){roomEnabled=false;clearLocal();$('voice-state').textContent='ارتباط با لابی قطع شده است';}},1000);
}
