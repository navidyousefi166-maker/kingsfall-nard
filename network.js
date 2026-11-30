const origin='https://bqgrtkziqvxxakeazoee.supabase.co';
const apikey='sb_publishable_HAwCdx2OFGSLad6DyJDD8A_64JNem1r';
const guestKey='kingsfall-nard-guest',accountKey='kingsfall-nard-account';
let renewing;
function read(key){try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}}
async function auth(path,body,access){
 const reply=await fetch(origin+'/auth/v1/'+path,{method:'POST',headers:{apikey,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},body:JSON.stringify(body)});
 const data=await reply.json().catch(()=>({}));
 if(!reply.ok){const e=new Error('درخواست انجام نشد.');e.code=data.error_code||data.code;e.status=reply.status;throw e}
 return data;
}
function store(key,data,email){
 if(!data.access_token||!data.refresh_token)throw Error('نشست ورود ایجاد نشد.');
 const session={expires_at:data.expires_at||Math.floor(Date.now()/1000)+data.expires_in,access_token:data.access_token,refresh_token:data.refresh_token};
 if(email)session.email=email;
 localStorage.setItem(key,JSON.stringify(session));return session;
}
export function accountEmail(){return read(accountKey)?.email||null}
async function token(){
 const account=read(accountKey),key=account?accountKey:guestKey,saved=account||read(guestKey);
 if(saved?.access_token&&saved.expires_at>Date.now()/1000+60)return saved.access_token;
 try{
  const result=saved?await auth('token?grant_type=refresh_token',{refresh_token:saved.refresh_token}):await auth('signup',{});
  if(key===accountKey&&read(accountKey)?.refresh_token!==saved.refresh_token)throw Error('حساب تغییر کرده است.');
  return store(key,result,account?.email).access_token;
 }catch(e){if(key===guestKey&&saved&&[400,401].includes(e.status))localStorage.removeItem(guestKey);throw e}
}
function gameToken(){if(!renewing)renewing=token().finally(()=>{renewing=null});return renewing}
export async function enterAccount(email,password){
 email=email.trim().toLowerCase();
 let result;
 try{result=await auth('token?grant_type=password',{email,password})}
 catch(e){
  if(e.code==='email_not_confirmed')throw Error('تأیید ایمیل هنوز در تنظیمات سرور فعال است.');
  if(e.code!=='invalid_credentials')throw e;
  if(password.length<8)throw Error('رمز حساب جدید باید حداقل ۸ نویسه باشد.');
  try{result=await auth('signup',{email,password})}
  catch(err){
   if(['user_already_exists','email_exists'].includes(err.code))throw Error('ایمیل یا رمز عبور صحیح نیست.');
   if(err.code==='weak_password')throw Error('رمز عبور قوی‌تری انتخاب کن.');
   throw err;
  }
  if(!result.access_token){
   if(result.user?.identities?.length===0||result.identities?.length===0)throw Error('ایمیل یا رمز عبور صحیح نیست.');
   throw Error('ثبت‌نام بدون تأیید ایمیل هنوز در تنظیمات سرور فعال نشده است.');
  }
 }
 if(!result.access_token||!result.user?.email||result.user.is_anonymous||result.user.email.toLowerCase()!==email)throw Error('ورود کامل نشد.');
 store(accountKey,result,result.user.email);
 return result.user.email;
}
export async function signOutAccount(){
 const saved=read(accountKey);
 if(!saved)return;
 try{const access=await gameToken();await auth('logout?scope=local',{},access)}catch{}
 if(read(accountKey)?.email===saved.email)localStorage.removeItem(accountKey);
}
export async function requestGame(action,params={}){
  const access=await gameToken();
  const cancel=action==='cancel';
  const result=await fetch(origin+'/rest/v1/rpc/'+(cancel?'nard_cancel_search':'nard_play'),{method:'POST',
    headers:{apikey,Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify(cancel?{game_id:params.game_id}:{action,...params})});
  if(!result.ok)throw Error('درخواست ثبت نشد. وضعیت بازی دوباره بررسی می‌شود.');
  return result.json();
}
