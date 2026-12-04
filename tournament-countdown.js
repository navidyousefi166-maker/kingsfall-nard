import {tournamentSchedule} from './network.js';
const $=id=>document.getElementById(id);
let start=NaN,server=NaN,anchor=0,busy=false,lastFetch=0;
function tick(){
 if(!Number.isFinite(start)||!Number.isFinite(server))return;
 const remaining=Math.max(0,start-server-(performance.now()-anchor));
 const sec=Math.ceil(remaining/1000);
 $('tc-h').textContent=String(Math.floor(sec/3600)).padStart(2,'0');
 $('tc-m').textContent=String(Math.floor(sec/60)%60).padStart(2,'0');
 $('tc-s').textContent=String(sec%60).padStart(2,'0');
 $('tc-progress').style.width=Math.max(0,Math.min(100,remaining/28800000*100))+'%';
 $('tc-label').textContent=sec===0?'در حال شروع تورنمنت':'تا شروع دوره بعد';
 document.querySelector('.tourney-card').classList.toggle('soon',sec<=300);
 if(sec===0&&performance.now()-lastFetch>3000)refresh();
}
async function refresh(){
 if(busy||document.hidden)return;
 busy=true;lastFetch=performance.now();
 try{const data=await tournamentSchedule();if(!data)return;
 const a=Date.parse(data.starts_at),b=Date.parse(data.server_now);
 if(!Number.isFinite(a)||!Number.isFinite(b))return;
 start=a;server=b;anchor=performance.now();
 const format=$('tc-format');if(format){const n=Number(data.best_of);format.textContent=n===1?'تک‌حذفی معمولی': [3,5,7].includes(n)?'Best of '+n:'—';}
 $('tc-count').textContent=Number(data.count).toLocaleString('fa-IR')+' ثبت‌نام‌شده';tick();
 }catch{}finally{busy=false}
}
refresh();setInterval(tick,250);setInterval(refresh,10000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();refresh()}});
addEventListener('pageshow',refresh);
