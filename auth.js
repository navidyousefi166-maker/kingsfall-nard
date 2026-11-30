import {accountEmail,enterAccount,signOutAccount} from './network.js';
const $=id=>document.getElementById(id);
const dialog=$('auth-dialog'),sign=$('sign-in'),form=$('auth-form'),email=$('auth-email'),password=$('auth-password'),message=$('auth-message');
let busy=false;
function refresh(){
 const current=accountEmail();
 sign.textContent=current?'Account':'Sign In';
 $('auth-title').textContent=current?'حساب کاربری':'ورود یا ثبت‌نام';
 $('auth-intro').hidden=!!current;form.hidden=!!current;
 $('auth-account').hidden=!current;$('auth-account').textContent=current||'';
 $('auth-logout').hidden=!current;
}
function setBusy(value){busy=value;for(const id of ['auth-send','auth-logout','auth-close','auth-show','auth-email','auth-password'])$(id).disabled=value}
sign.onclick=()=>{message.textContent='';password.value='';password.type='password';$('auth-show').textContent='نمایش';refresh();dialog.showModal()};
$('auth-close').onclick=()=>{if(!busy){password.value='';dialog.close()}};
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();else password.value=''});
$('auth-show').onclick=()=>{password.type=password.type==='password'?'text':'password';$('auth-show').textContent=password.type==='password'?'نمایش':'پنهان'};
form.addEventListener('submit',async e=>{
 e.preventDefault();if(busy)return;setBusy(true);message.textContent='در حال ورود…';
 try{await enterAccount(email.value,password.value);refresh();message.textContent='ورود موفق بود.'}
 catch(err){message.textContent=err.status===429?'درخواست‌های زیادی ارسال شده؛ کمی بعد امتحان کن.':err.status?'ورود انجام نشد. اطلاعات را بررسی کن و دوباره تلاش کن.':err.message}
 finally{password.value='';password.type='password';$('auth-show').textContent='نمایش';setBusy(false)}
});
$('auth-logout').onclick=async()=>{if(busy)return;setBusy(true);try{await signOutAccount();refresh();message.textContent='از حساب خارج شدی.'}finally{setBusy(false)}};
refresh();addEventListener('pageshow',refresh);
