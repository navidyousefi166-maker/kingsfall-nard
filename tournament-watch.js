import {accountEmail,tournamentRequest} from './network.js';
let checking=false,leaving=false;
async function check(){
 if(checking||leaving||document.hidden||!accountEmail())return;
 checking=true;
 try{
 const email=accountEmail();const t=await tournamentRequest('status');
 if(email!==accountEmail())return;
 if(t.match_phase==='playing'&&t.game_id){
 const current=new URLSearchParams(location.search).get('match');
 if(current===t.game_id)return;
 leaving=true;location.replace('board.html?online&match='+encodeURIComponent(t.game_id));
 }
 }catch{}finally{checking=false}
}
check();setInterval(check,3500);addEventListener('pageshow',check);document.addEventListener('visibilitychange',check);
