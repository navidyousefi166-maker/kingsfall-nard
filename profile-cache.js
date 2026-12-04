(()=> {
  'use strict';
  const accountKey='kingsfall-nard-account', cacheKey='nard-profile-preview-v1';
  function read(key){try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}}
  function account(){
    const a=read(accountKey);
    if(!a?.email||!a.access_token)return null;
    try{
      const p=a.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
      const id=JSON.parse(atob(p.padEnd(Math.ceil(p.length/4)*4,'='))).sub;
      return typeof id==='string'&&id?{id,email:a.email}:null;
    }catch{return null}
  }
  function key(){const a=account();return a?JSON.stringify([a.id,a.email]):null}
  function get(){
    const k=key(),v=read(cacheKey);
    return k&&v?.key===k?{name:typeof v.name==='string'?v.name:null,avatar:typeof v.avatar==='string'&&v.avatar.length<=87384&&/^[A-Za-z0-9+/]+={0,2}$/.test(v.avatar)?v.avatar:null}:{name:null,avatar:null};
  }
  function save(patch,expected){
    if(!expected||expected!==key())return;
    try{localStorage.setItem(cacheKey,JSON.stringify({...get(),...patch,key:expected}))}catch{}
  }
  function clear(){try{localStorage.removeItem(cacheKey)}catch{}}
  function paint(button,email,name,avatar){
    if(!button)return;
    const photo=email&&avatar;
    button.classList.toggle('has-profile-photo',!!photo);
    button.style.cssText=photo?'flex:none;width:46px;height:46px;padding:0;border-radius:50%;overflow:hidden;display:grid;place-items:center;box-shadow:0 2px 6px #0005':'flex:none;font-size:14px;padding:7px 16px;white-space:nowrap';
    button.setAttribute('aria-label',email?'حساب کاربری و تغییر عکس':'ورود یا ثبت‌نام');
    button.title=email?(name||'حساب کاربری'):'ورود';
    if(photo){
      const src='data:image/jpeg;base64,'+photo;
      let img=button.querySelector('img');
      if(!img){img=document.createElement('img');img.alt='';img.style.cssText='display:block;width:100%;height:100%;object-fit:cover;border-radius:50%;pointer-events:none';button.replaceChildren(img)}
      if(img.getAttribute('src')!==src)img.src=src;
    }else{
      const label=email?(name||'Account'):'Sign In';
      if(button.textContent!==label||button.querySelector('img'))button.textContent=label;
    }
  }
  window.nardProfileCache={key,get,save,clear,paint};
  const v=get();
  paint(document.getElementById('sign-in'),read(accountKey)?.email||null,v.name,v.avatar);
})();
