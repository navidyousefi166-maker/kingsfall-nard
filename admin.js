import {isNardAdmin} from './network.js';
const panel=document.getElementById('admin-panel'),status=document.getElementById('admin-status');let epoch=0;
async function verify(){const e=++epoch;panel.hidden=true;try{const ok=await isNardAdmin();if(e!==epoch)return;if(!ok){location.replace('index.html');return}status.hidden=true;panel.hidden=false}catch{if(e===epoch){status.hidden=false;status.textContent='بررسی دسترسی ناموفق بود.'}}}
addEventListener('pageshow',verify);addEventListener('storage',verify);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void verify()});
