import {accountEmail,tournamentRequest} from './network.js';
const POLL_BASE=3500,POLL_MAX=30000;
let checking=false,leaving=false,pollDelay=POLL_BASE,pollDue=0,pollTimer=null;
let failures=0,warning=null,watchedEmail=null;
function hideWarning(){
 if(warning){warning.remove();warning=null}
}
function showWarning(){
 if(warning||document.hidden||!document.body)return;
 warning=document.createElement('div');
 warning.id='tournament-connection-warning';
 warning.setAttribute('role','status');
 warning.setAttribute('aria-live','polite');
 warning.setAttribute('aria-atomic','true');
 warning.dir='rtl';
 warning.style.cssText='position:fixed;top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:1000;width:max-content;max-width:calc(100vw - 24px);box-sizing:border-box;padding:8px 12px;border:1px solid #e8ba69;border-radius:10px;background:#322518;color:#ffe5b5;font:inherit;font-size:12px;line-height:1.55;text-align:center;box-shadow:0 3px 12px #0005;pointer-events:none';
 const title=document.createElement('strong');
 title.style.display='block';
 title.textContent='ارتباط با سرور تورنمنت برقرار نیست';
 const detail=document.createElement('span');
 detail.textContent='در حال تلاش برای اتصال مجدد…';
 warning.append(title,detail);
 document.body.append(warning);
}
function resetConnection(){
 failures=0;pollDelay=POLL_BASE;hideWarning();
}
function trackAccount(){
 const email=accountEmail()||null;
 if(email!==watchedEmail){watchedEmail=email;resetConnection();pollDue=0}
 return email;
}
function schedulePoll(delay=pollDelay){
 clearTimeout(pollTimer);pollTimer=null;pollDue=performance.now()+delay;
 if(!document.hidden&&!leaving)pollTimer=setTimeout(()=>void check(),delay);
}
function wakePoll(){
 clearTimeout(pollTimer);pollTimer=null;
 const email=trackAccount();
 if(document.hidden||checking||leaving)return;
 if(email&&failures>=2)showWarning();
 const remaining=Math.max(0,pollDue-performance.now());
 if(pollDelay>POLL_BASE&&remaining>0)schedulePoll(remaining);
 else void check();
}
async function check(){
 if(checking||leaving||document.hidden)return;
 const email=trackAccount();
 if(!email){resetConnection();schedulePoll();return}
 clearTimeout(pollTimer);pollTimer=null;checking=true;
 try{
 const t=await tournamentRequest('status');
 if(email!==trackAccount())return;
 resetConnection();
 if(t.match_phase==='playing'&&t.game_id){
 const current=new URLSearchParams(location.search).get('match');
 if(current===t.game_id)return;
 leaving=true;location.replace('board.html?online&match='+encodeURIComponent(t.game_id));
 }
 }catch{
 if(email===trackAccount()){
  failures++;pollDelay=Math.min(POLL_MAX,pollDelay*2);
  if(failures>=2)showWarning();
 }
 }finally{checking=false;schedulePoll()}
}
wakePoll();addEventListener('pageshow',wakePoll);document.addEventListener('visibilitychange',wakePoll);addEventListener('online',()=>{pollDue=0;wakePoll()});
