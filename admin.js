import {isNardAdmin,adminTournament} from './network.js';
const panel=document.getElementById('admin-panel'),status=document.getElementById('admin-status');let epoch=0;
async function verify(){const e=++epoch;panel.hidden=true;try{const ok=await isNardAdmin();if(e!==epoch)return;if(!ok){location.replace('index.html');return}const format=await adminTournament();if(e!==epoch)return;document.getElementById('best-of').value=String(format);document.getElementById('save-best-of').disabled=false;status.hidden=true;panel.hidden=false}catch{if(e===epoch){status.hidden=false;status.textContent='بررسی دسترسی ناموفق بود.'}}}
addEventListener('pageshow',verify);addEventListener('storage',verify);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void verify()});

const save=document.getElementById('save-best-of'),format=document.getElementById('best-of'),note=document.getElementById('format-status');save.onclick=async()=>{save.disabled=true;note.textContent='در حال ذخیره…';try{format.value=String(await adminTournament(Number(format.value)));note.textContent='تنظیمات ذخیره شد.'}catch(e){note.textContent=e.message}finally{save.disabled=false}};
