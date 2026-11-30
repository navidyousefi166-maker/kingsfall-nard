const origin='https://bqgrtkziqvxxakeazoee.supabase.co';
const apikey='sb_publishable_HAwCdx2OFGSLad6DyJDD8A_64JNem1r';
const sessionKey='kingsfall-nard-guest';
let renewing;
async function token(){
  let saved=JSON.parse(localStorage.getItem(sessionKey)||'null');
  if(saved && saved.expires_at>Date.now()/1000+60)return saved.access_token;
  const endpoint=saved?'/auth/v1/token?grant_type=refresh_token':'/auth/v1/signup';
  const reply=await fetch(origin+endpoint,{method:'POST',headers:{apikey,'Content-Type':'application/json'},
    body:JSON.stringify(saved?{refresh_token:saved.refresh_token}:{})});
  if(!reply.ok){
    if(saved&&[400,401].includes(reply.status))localStorage.removeItem(sessionKey);
    throw Error('ورود مهمان انجام نشد. دوباره تلاش کن.');
  }
  saved=await reply.json();
  localStorage.setItem(sessionKey,JSON.stringify({expires_at:saved.expires_at,access_token:saved.access_token,refresh_token:saved.refresh_token}));
  return saved.access_token;
}
export async function requestGame(action,params={}){
  if(!renewing)renewing=token().finally(()=>{renewing=null});
  const access=await renewing;
  const cancel=action==='cancel';
  const result=await fetch(origin+'/rest/v1/rpc/'+(cancel?'nard_cancel_search':'nard_play'),{method:'POST',
    headers:{apikey,Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify(cancel?{game_id:params.game_id}:{action,...params})});
  if(!result.ok)throw Error('درخواست ثبت نشد. وضعیت بازی دوباره بررسی می‌شود.');
  return result.json();
}
