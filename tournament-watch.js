import {matchRoute,matchSessionKey} from './network.js?v=20261204-route';
let pending=null,leaving=false,timer=null,delay=1800,epoch=0;
const current=()=>new URLSearchParams(location.search).get('match');
const isBoard=()=>location.pathname.endsWith('/board.html');
const onHome=()=>location.pathname.endsWith('/')||location.pathname.endsWith('/index.html');
export async function routeMatch({explicit=false}={}){
 if(leaving)return true;
 const account=matchSessionKey();
 if(!account)return false;
 const generation=epoch;
 if(!pending){
   const request=matchRoute();
   pending=request;
   request.finally(()=>{if(pending===request)pending=null}).catch(()=>{});
 }
 const selected=await pending;
 if(leaving)return true;
 if(generation!==epoch||account!==matchSessionKey()||document.hidden)return false;
 if(!selected.game_id)return false;
 if(current()===selected.game_id)return true;
 // Rooms and quick play may resume from home, or through an explicit match action.
 // Do not interrupt an unrelated offline game or room with a low-priority match.
 if(selected.priority===1&&!explicit&&!onHome())return false;
 leaving=true;
 const mode=selected.kind==='league'?'&league=1':'';
 location.replace('board.html?online'+mode+'&match='+encodeURIComponent(selected.game_id));
 return true;
}
async function check(){
 clearTimeout(timer);
 if(document.hidden||leaving)return;
 try{await routeMatch();delay=1800}
 catch{delay=Math.min(delay*2,15000)}
 finally{if(!document.hidden&&!leaving)timer=setTimeout(check,delay)}
}
function wake(){clearTimeout(timer);if(!document.hidden&&!leaving)void check()}
addEventListener('pageshow',()=>{epoch++;leaving=false;pending=null;wake()});
addEventListener('pagehide',()=>{epoch++;clearTimeout(timer)});
addEventListener('online',wake);
document.addEventListener('visibilitychange',wake);
void check();
