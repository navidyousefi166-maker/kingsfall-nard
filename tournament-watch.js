import {accountEmail,tournamentRequest} from './network.js';
const POLL_BASE=3500,POLL_MAX=30000;
let checking=false,leaving=false,pollDelay=POLL_BASE,pollDue=0,pollTimer=null;
function schedulePoll(delay=pollDelay){
 clearTimeout(pollTimer);pollTimer=null;pollDue=performance.now()+delay;
 if(!document.hidden&&!leaving)pollTimer=setTimeout(()=>void check(),delay);
}
function wakePoll(){
 clearTimeout(pollTimer);pollTimer=null;
 if(document.hidden||checking||leaving)return;
 const remaining=Math.max(0,pollDue-performance.now());
 if(pollDelay>POLL_BASE&&remaining>0)schedulePoll(remaining);
 else void check();
}
async function check(){
 if(checking||leaving||document.hidden)return;
 if(!accountEmail()){pollDelay=POLL_BASE;schedulePoll();return}
 clearTimeout(pollTimer);pollTimer=null;checking=true;
 try{
 const email=accountEmail();const t=await tournamentRequest('status');
 if(email!==accountEmail())return;
 pollDelay=POLL_BASE;
 if(t.match_phase==='playing'&&t.game_id){
 const current=new URLSearchParams(location.search).get('match');
 if(current===t.game_id)return;
 leaving=true;location.replace('board.html?online&match='+encodeURIComponent(t.game_id));
 }
 }catch{pollDelay=Math.min(POLL_MAX,pollDelay*2)}finally{checking=false;schedulePoll()}
}
wakePoll();addEventListener('pageshow',wakePoll);document.addEventListener('visibilitychange',wakePoll);addEventListener('online',()=>{pollDue=0;wakePoll()});
