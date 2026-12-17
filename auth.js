import {accountEmail,enterAccount,signOutAccount,getAvatars,setAvatar,profileUsername,tokenWallet,isNardAdmin,registeredBillingSession} from './network.js';
const $=id=>document.getElementById(id);
const dialog=$('auth-dialog'),sign=$('sign-in'),form=$('auth-form'),email=$('auth-email'),password=$('auth-password'),message=$('auth-message');
let busy=false,avatarEpoch=0;
const profileCache=window.nardProfileCache;
let profileKey=null;
const avatarPanel=document.createElement('section');
avatarPanel.hidden=true;avatarPanel.style.cssText='text-align:center;margin:10px 0';
const avatarButton=document.createElement('button');avatarButton.type='button';avatarButton.setAttribute('aria-label','انتخاب عکس پروفایل');avatarButton.style.cssText='display:flex;align-items:center;justify-content:center;width:86px;height:86px;border-radius:50%;margin:8px auto;padding:0;overflow:hidden;font-size:30px;background:var(--nard-bg);color:var(--nard-fg)';
const avatarImage=document.createElement('img');avatarImage.alt='';avatarImage.style.cssText='width:100%;height:100%;object-fit:cover';avatarImage.hidden=true;
const avatarIcon=document.createElement('span');avatarIcon.textContent='＋';avatarButton.append(avatarImage,avatarIcon);
const avatarHint=document.createElement('p');avatarHint.textContent='برای تغییر عکس پروفایل روی دایره بزن.';avatarHint.style.fontSize='12px';
const avatarFile=document.createElement('input');avatarFile.type='file';avatarFile.accept='image/jpeg,image/png,image/webp,image/gif';avatarFile.hidden=true;
const avatarRemove=document.createElement('button');avatarRemove.type='button';avatarRemove.textContent='حذف عکس';avatarRemove.hidden=true;avatarRemove.style.cssText='font-size:12px;padding:5px 12px';
avatarPanel.append(avatarButton,avatarHint,avatarFile,avatarRemove);$('auth-account').before(avatarPanel);
const usernamePanel=document.createElement('form');usernamePanel.hidden=true;usernamePanel.style.cssText='margin:16px 0;padding:12px;border:1px solid var(--nard-line);border-radius:12px;text-align:right';
const usernameLabel=document.createElement('label');usernameLabel.htmlFor='profile-username';usernameLabel.textContent='نام کاربری';
const usernameInput=document.createElement('input');usernameInput.id='profile-username';usernameInput.type='text';usernameInput.dir='auto';usernameInput.maxLength=24;usernameInput.minLength=1;usernameInput.required=true;usernameInput.autocomplete='off';usernameInput.placeholder='نام کاربری دلخواه';
const usernameHint=document.createElement('small');usernameHint.textContent='نام دلخواهت را انتخاب کن؛ تکراری یا رکیک نباشد (حداکثر ۲۴ کاراکتر).';usernameHint.style.cssText='display:block;color:var(--nard-muted);font-size:11px;margin-bottom:8px';
const usernameSave=document.createElement('button');usernameSave.type='submit';usernameSave.className='gold';usernameSave.textContent='ذخیره نام کاربری';
usernamePanel.append(usernameLabel,usernameInput,usernameHint,usernameSave);$('auth-account').before(usernamePanel);
const walletPanel=document.createElement('div');walletPanel.hidden=true;walletPanel.style.cssText='display:flex;justify-content:space-between;align-items:center;padding:12px;border:1px solid var(--nard-line);border-radius:12px;margin:12px 0';const walletLabel=document.createElement('span');walletLabel.textContent='موجودی توکن';const walletValue=document.createElement('strong');walletValue.style.color='var(--nard-accent)';walletPanel.append(walletLabel,walletValue);$('auth-account').before(walletPanel);let walletEpoch=0;
async function loadWallet(){const current=accountEmail(),e=++walletEpoch;walletPanel.hidden=!current;walletValue.textContent='—';if(!current)return;try{const w=await tokenWallet();if(e===walletEpoch&&accountEmail()===current)walletValue.textContent=String(w.balance).replace(/[0-9]/g,x=>'۰۱۲۳۴۵۶۷۸۹'[Number(x)])+' توکن'}catch{if(e===walletEpoch)walletValue.textContent='نامشخص'}}
let usernameEpoch=0,usernameEmail=null,usernameValue=null;
async function loadUsername(){
 const epoch=++usernameEpoch,current=accountEmail(),key=profileCache.key();
 if(usernameEmail!==current){usernameEmail=current;usernameValue=profileCache.get().name;usernameInput.value=usernameValue||'';}
 if(!current)return;
 try{const name=await profileUsername();if(epoch===usernameEpoch&&accountEmail()===current&&key===profileCache.key()){usernameValue=name;usernameInput.value=name||'';profileCache.save({name},key);paintHeader()}}catch{}
}
usernamePanel.addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!accountEmail())return;
 const current=accountEmail(),key=profileCache.key();++usernameEpoch;setBusy(true);message.textContent='در حال ذخیره نام کاربری…';
 try{const name=await profileUsername(usernameInput.value.trim());if(accountEmail()===current&&key===profileCache.key()){usernameEmail=current;usernameValue=name;usernameInput.value=name||'';profileCache.save({name},key);paintHeader();message.textContent='نام کاربری ذخیره شد.'}}
 catch(err){message.textContent=err.message}finally{setBusy(false)}
});
let headerAvatar=null,headerEmail=null;
function paintHeader(){
 const current=accountEmail();
 profileCache.paint(sign,current,usernameEmail===current?usernameValue:null,headerEmail===current?headerAvatar:null);
}
function paintAvatar(base64){
 avatarImage.hidden=!base64;avatarIcon.hidden=!!base64;avatarRemove.hidden=!base64;
 if(base64)avatarImage.src='data:image/jpeg;base64,'+base64;else avatarImage.removeAttribute('src');
 headerEmail=accountEmail();headerAvatar=base64||null;paintHeader();
}
function hydrateProfile(){
 const current=accountEmail(),key=profileCache.key();
 if(profileKey!==key||usernameEmail!==current||headerEmail!==current){
  ++usernameEpoch;++avatarEpoch;profileKey=key;
  const cached=profileCache.get();
  usernameEmail=current;usernameValue=cached.name;usernameInput.value=cached.name||'';
  paintAvatar(cached.avatar);
 }
}
async function loadAvatar(){
 const epoch=++avatarEpoch,email=accountEmail(),key=profileCache.key();
 if(!email)return;
 try{const a=await getAvatars();if(epoch===avatarEpoch&&accountEmail()===email&&key===profileCache.key()){profileCache.save({avatar:a.self||null},key);paintAvatar(a.self)}}catch{}
}
async function compressAvatar(file){
 if(!file||!/^image\/(jpeg|png|webp|gif)$/.test(file.type)||file.size>15000000)throw Error('عکس معتبر کمتر از ۱۵ مگابایت انتخاب کن.');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=192;canvas.height=192;
  const ctx=canvas.getContext('2d');const side=Math.min(img.naturalWidth,img.naturalHeight);
  if(!side)throw Error('عکس معتبر نیست.');
  ctx.fillStyle='#eeeeee';ctx.fillRect(0,0,192,192);
  ctx.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,192,192);
  for(const q of [.86,.72,.56,.4]){const data=canvas.toDataURL('image/jpeg',q).split(',')[1];if(data&&data.length<=87384)return data}
  throw Error('حجم عکس زیاد است.');
 }finally{URL.revokeObjectURL(url)}
}
avatarButton.onclick=()=>{if(!busy&&accountEmail())avatarFile.click()};
avatarFile.onchange=async()=>{const file=avatarFile.files[0];avatarFile.value='';if(!file||busy||!accountEmail())return;setBusy(true);++avatarEpoch;const key=profileCache.key();message.textContent='در حال ذخیره عکس…';try{const data=await compressAvatar(file);if(key!==profileCache.key())return;await setAvatar(data);if(key!==profileCache.key())return;profileCache.save({avatar:data},key);paintAvatar(data);message.textContent='عکس پروفایل ذخیره شد.'}catch(e){message.textContent=e.message||'ذخیره عکس انجام نشد.'}finally{setBusy(false)}};
avatarRemove.onclick=async()=>{if(busy||!accountEmail())return;setBusy(true);++avatarEpoch;const key=profileCache.key();try{await setAvatar(null);if(key!==profileCache.key())return;profileCache.save({avatar:null},key);paintAvatar(null);message.textContent='عکس پروفایل حذف شد.'}catch(e){message.textContent=e.message}finally{setBusy(false)}};

const adminLink=document.createElement('a');adminLink.href='admin.html';adminLink.textContent='مدیریت';adminLink.className='gold';adminLink.style.cssText='display:none;padding:7px 12px;text-decoration:none';sign.before(adminLink);let adminEpoch=0;
async function refreshAdmin(){const e=++adminEpoch;adminLink.style.display='none';try{if(await isNardAdmin()&&e===adminEpoch&&accountEmail())adminLink.style.display='inline-flex'}catch{}}
addEventListener('storage',e=>{if(e.key==='kingsfall-nard-account'&&profileKey!==profileCache.key())refresh();});
function refresh(){
 void refreshAdmin();
 const current=accountEmail();
 hydrateProfile();paintHeader();
 $('auth-title').textContent=current?'حساب کاربری':'ورود یا ثبت‌نام';
 $('auth-intro').hidden=!!current;form.hidden=!!current;
 $('auth-account').hidden=!current;$('auth-account').textContent=current||'';
 $('auth-logout').hidden=!current;avatarPanel.hidden=!current;usernamePanel.hidden=!current;void loadAvatar();void loadUsername();void loadWallet();
}
function setBusy(value){busy=value;for(const id of ['auth-send','auth-logout','auth-close','auth-show','auth-email','auth-password'])$(id).disabled=value;avatarButton.disabled=value;avatarRemove.disabled=value;usernameInput.disabled=value;usernameSave.disabled=value}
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
$('auth-logout').onclick=async()=>{if(busy)return;setBusy(true);try{await signOutAccount();profileCache.clear();refresh();message.textContent='از حساب خارج شدی.'}finally{setBusy(false)}};
const shop=$('token-shop'),shopOpen=$('token-shop-open'),shopBalance=$('shop-balance'),shopStatus=$('shop-status'),shopSign=$('shop-sign-in');let shopEpoch=0;
shopOpen.onclick=async()=>{if(shop.open||dialog.open||sign.disabled)return;const e=++shopEpoch,current=accountEmail();shopBalance.textContent='—';shopSign.hidden=!!current;shopStatus.textContent=current?'در حال دریافت موجودی…':'برای مشاهده موجودی وارد حساب کاربری شوید. خرید توکن فعلاً غیرفعال است.';shop.showModal();if(!current)return;try{const w=await tokenWallet();if(e!==shopEpoch||!shop.open||accountEmail()!==current)return;shopBalance.textContent=String(w.balance).replace(/[0-9]/g,x=>'۰۱۲۳۴۵۶۷۸۹'[Number(x)])+' توکن';shopStatus.textContent=window.NardBazaar?'برای خرید، بسته را انتخاب کنید.':'خرید توکن در نسخه وب فعلاً غیرفعال است.'}catch{if(e===shopEpoch&&shop.open)shopStatus.textContent='دریافت موجودی ناموفق بود.'}};
$('shop-close').onclick=()=>shop.close();shop.addEventListener('close',()=>{++shopEpoch});shopSign.onclick=()=>{shop.close();sign.click()};
const shopPacks=[...shop.querySelectorAll('[data-token-pack]')],shopPay=$('shop-pay'),shopSelection=$('shop-selection');let selectedPack=null;
function resetPack(){selectedPack=null;shopPacks.forEach(b=>b.setAttribute('aria-pressed','false'));shopSelection.hidden=true;shopPay.hidden=true;}
shopPacks.forEach(b=>b.addEventListener('click',()=>{selectedPack=Number(b.dataset.tokenPack);shopPacks.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));shopSelection.textContent=selectedPack===20?'بسته ۲۰ توکن — ۵۰٬۰۰۰ تومان':'بسته ۵۰ توکن — ۱۰۰٬۰۰۰ تومان';shopSelection.hidden=false;shopPay.hidden=false;shopPay.textContent=accountEmail()?'ادامه خرید':'ورود برای خرید';}));
let billingBusy=false;
const billingTexts={disabled:'پرداخت هنوز فعال نشده است.',unavailable:'پرداخت فعلاً در دسترس نیست؛ دوباره تلاش کنید.',bazaar_unavailable:'ارتباط با بازار برقرار نشد. نصب و ورود به بازار را بررسی کنید.',pending:'در صورت پرداخت، خرید محفوظ است؛ با همان حساب دوباره تلاش کنید.',canceled:'خرید لغو شد.',credited:'خرید تأیید شد و موجودی به‌روزرسانی شد.',recovered:'خرید قبلی بازیابی شد. برای خرید جدید دوباره تأیید کنید.',busy:'درخواست دیگری در جریان است.',invalid:'درخواست نامعتبر است.'};
const bridge=window.NardBazaar,callbacks=new Map();
if(bridge)bridge.onmessage=e=>{try{const d=JSON.parse(e.data),fn=callbacks.get(d.id);if(fn)fn(d.code)}catch{}};
async function billingCall(action,sku=''){
 if(!bridge)return 'disabled';
 const jwt=await registeredBillingSession(),id=crypto.randomUUID();
 return new Promise(resolve=>{
  const finish=code=>{clearTimeout(timer);callbacks.delete(id);resolve(code)};
  const timer=setTimeout(()=>finish('pending'),245000);
  callbacks.set(id,finish);
  try{bridge.postMessage(JSON.stringify({id,action,sku,jwt}))}catch{finish('unavailable')}
 });
}
async function refreshBillingWallet(){
 const current=accountEmail();if(!current)return;
 try{const w=await tokenWallet();if(accountEmail()===current)shopBalance.textContent=String(w.balance).replace(/[0-9]/g,x=>'۰۱۲۳۴۵۶۷۸۹'[Number(x)])+' توکن'}catch{}
 void loadWallet();
}
async function runBilling(action,sku=''){
 if(billingBusy||!accountEmail()||!bridge)return;
 billingBusy=true;shopPay.disabled=true;const email=accountEmail();
 if(action==='buy')shopStatus.textContent='در حال ارتباط با بازار…';
 try{
  const code=await billingCall(action,sku);
  if(accountEmail()!==email)return;
  if(code!=='no_pending'&&(action==='buy'||code==='credited'||code==='recovered'||(shop.open&&code==='pending')))shopStatus.textContent=billingTexts[code]||billingTexts.unavailable;
  if(code==='credited'||code==='recovered'||code==='pending')await refreshBillingWallet();
 }catch{if(action==='buy')shopStatus.textContent=billingTexts.unavailable}
 finally{billingBusy=false;shopPay.disabled=false;}
}
shopPay.addEventListener('click',()=>{
 if(!selectedPack||billingBusy)return;
 if(!accountEmail()){shop.close();sign.click();return;}
 if(!bridge){shopStatus.textContent='پرداخت فقط در اپلیکیشن بازار در دسترس خواهد بود.';return;}
 void runBilling('buy',selectedPack===20?'Token20':'tokens_50');
});
const recover=()=>{if(accountEmail()&&bridge&&!billingBusy)void runBilling('recover')};
addEventListener('online',recover);addEventListener('pageshow',recover);
addEventListener('nard-bazaar-resume',recover);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)recover()});
shopOpen.addEventListener('click',recover);
setTimeout(recover,0);
shop.addEventListener('close',resetPack);
refresh();addEventListener('pageshow',e=>{if(e.persisted)refresh()});
