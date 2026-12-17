// Kingsfall Nard only. All crediting is server-side; never trust a mobile success callback.
const app = "ir.kingsfall.nard";
const skus = new Set(["Token20", "tokens_50"]);
const base = Deno.env.get("SUPABASE_URL")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const publicKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const market = "https://pardakht.cafebazaar.ir/devapi/v2";
const enabled = () => Deno.env.get("NARD_BAZAAR_ENABLED") === "true" && ["NARD_BAZAAR_CLIENT_ID","NARD_BAZAAR_CLIENT_SECRET","NARD_BAZAAR_REFRESH_TOKEN"].every(k => !!Deno.env.get(k));
const json = (body: unknown,status=200) => Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let cached: { token: string; until: number } | undefined;
let refreshing: Promise<string> | undefined;
async function marketToken(): Promise<string> {
 if(cached && cached.until>Date.now()) return cached.token;
 if(!refreshing) refreshing=(async()=>{
  const body=new URLSearchParams({grant_type:"refresh_token",client_id:Deno.env.get("NARD_BAZAAR_CLIENT_ID")!,client_secret:Deno.env.get("NARD_BAZAAR_CLIENT_SECRET")!,refresh_token:Deno.env.get("NARD_BAZAAR_REFRESH_TOKEN")!});
  const r=await fetch(market+"/auth/token/",{method:"POST",body,redirect:"error",signal:AbortSignal.timeout(10000)});
  if(!r.ok) throw Error("Bazaar token unavailable");
  const x=await r.json();
  if(typeof x.access_token!=="string"||!x.access_token||!Number.isFinite(Number(x.expires_in))||Number(x.expires_in)<=0) throw Error("Invalid Bazaar token");
  cached={token:x.access_token,until:Date.now()+Math.max(0,Number(x.expires_in)-60)*1000};
  return cached.token;
 })().finally(()=>{refreshing=undefined});
 return refreshing;
}
async function rpc(name:string,params:Record<string,unknown>) {
 const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},body:JSON.stringify(params),signal:AbortSignal.timeout(10000)});
 if(!r.ok) throw Error("Order could not be processed");
 return await r.json();
}
async function verifyPurchase(sku:string,token:string) {
 const key=await marketToken();
 const u=new URL(market+"/api/validate/"+app+"/inapp/"+encodeURIComponent(sku)+"/purchases/"+encodeURIComponent(token)+"/");
 u.searchParams.set("access_token",key);
 const r=await fetch(u,{redirect:"error",signal:AbortSignal.timeout(12000)});
 if(r.status===401){cached=undefined;throw Error("Bazaar authorization expired; retry");}
 if(!r.ok) throw Error("Bazaar did not verify payment");
 const data=await r.json();
 if(data.purchaseState!==0 || ![0,1].includes(data.consumptionState) || typeof data.developerPayload!=="string" || !uuid.test(data.developerPayload)) throw Error("Purchase is not valid");
 return data.developerPayload;
}
Deno.serve(async req=>{
 if(req.method!=="POST")return json({error:"method_not_allowed"},405);
 if(!enabled())return json({error:"billing_unavailable"},503);
 try{
  const header=req.headers.get("Authorization")||"";
  if(!/^Bearer [^\s]+$/.test(header))return json({error:"sign_in_required"},401);
  const a=await fetch(base+"/auth/v1/user",{headers:{apikey:publicKey,Authorization:header},signal:AbortSignal.timeout(8000)});
  if(!a.ok)return json({error:"sign_in_required"},401);
  const user=await a.json();
  if(!uuid.test(user.id||"")||!user.email||user.is_anonymous!==false)return json({error:"registered_account_required"},403);
  const length=Number(req.headers.get("content-length")||"0");
  if(length>16000)return json({error:"invalid_request"},413);
  const reader=req.body?.getReader();
  if(!reader)return json({error:"invalid_request"},400);
  const decoder=new TextDecoder();let raw="",size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16000){await reader.cancel();return json({error:"invalid_request"},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
  let body;try{body=JSON.parse(raw);}catch{return json({error:"invalid_request"},400);}
  if(!body||typeof body!=="object"||Array.isArray(body)||!["status","begin","settle"].includes(body.action))return json({error:"invalid_action"},400);
  if(body.action!=="status"&&!skus.has(body.sku))return json({error:"invalid_sku"},400);
  if(body.action==="settle"&&(typeof body.purchaseToken!=="string"||body.purchaseToken.length<1||body.purchaseToken.length>1000))return json({error:"invalid_purchase_token"},400);
  if(await rpc("nard_bazaar_allow_request",{p_account:user.id,p_action:body.action})!==true)return json({error:"too_many_requests"},429);
  if(body.action==="status"){await marketToken();return json({enabled:true});}
  if(!skus.has(body.sku))return json({error:"invalid_sku"},400);
  if(body.action==="begin"){
   await marketToken();
   return json(await rpc("nard_bazaar_begin",{p_account:user.id,p_sku:body.sku}));
  }
  if(body.action==="settle"){
   if(typeof body.purchaseToken!=="string"||body.purchaseToken.length<1||body.purchaseToken.length>1000)return json({error:"invalid_purchase_token"},400);
   const order=await verifyPurchase(body.sku,body.purchaseToken);
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body.purchaseToken))),b=>b.toString(16).padStart(2,"0")).join("");
   return json(await rpc("nard_bazaar_settle",{p_account:user.id,p_order:order,p_sku:body.sku,p_token_hash:hash}));
  }
  return json({error:"invalid_action"},400);
 }catch{return json({error:"verification_unavailable_or_order_mismatch"},409);}
});
