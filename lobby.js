import {requestGame} from './network.js';

const button=document.getElementById('quick-play');
const label=document.getElementById('quick-label');
const status=document.getElementById('queue-status');
let searching=false, cancelling=false, busy=false, gameId=null, timer;

function reset(message=''){
  clearTimeout(timer);
  searching=false;
  cancelling=false;
  gameId=null;
  button.disabled=false;
  document.getElementById('sign-in').disabled=false;
  label.textContent='کوئیک‌پلی';
  status.textContent=message;
}

async function poll(){
  if(!searching || busy)return;
  busy=true;
  clearTimeout(timer);
  try{
    let state=gameId?await requestGame('status',{game_id:gameId}):await requestGame('join');
    gameId=state.id;
    if(cancelling && state.phase==='waiting')state=await requestGame('cancel',{game_id:gameId});
    if(state.phase==='move' || state.phase==='roll'){
      searching=false;
      button.disabled=true;
      status.textContent=state.resumed?'یک مسابقه فعال داری. در حال بازگشت به همان مسابقه…':'حریف پیدا شد. در حال ورود به مسابقه…';
      location.assign('board.html?online&match='+encodeURIComponent(state.id));
    }else if(state.phase==='waiting'){
      status.textContent='در حال جست‌وجوی حریف…';
    }else{
      reset(cancelling?'جست‌وجو لغو شد.':'جست‌وجو پایان یافت.');
    }
  }catch{
    if(cancelling && !gameId)reset();
    else status.textContent=cancelling?'در حال تلاش دوباره برای لغو جست‌وجو…':'ارتباط برقرار نشد. در حال تلاش دوباره…';
  }finally{
    busy=false;
    if(searching)timer=setTimeout(poll,2000);
  }
}
button.onclick=()=>{
  if(searching){
    cancelling=true;
    button.disabled=true;
    status.textContent='در حال لغو جست‌وجو…';
  }else{
    searching=true;
    document.getElementById('sign-in').disabled=true;
    label.textContent='لغو جست‌وجو';
    status.textContent='در حال جست‌وجوی حریف…';
  }
  poll();
};
addEventListener('pagehide',()=>reset());
if(new URLSearchParams(location.search).has('search'))button.click();
