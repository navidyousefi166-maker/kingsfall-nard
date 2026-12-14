(()=>{
 const themes=[["arcade","بنفش و مرجانی"],["emerald","زمرد و طلا"],["sapphire","یاقوت کبود و مسی"],["ruby","شرابی و سبز مریم‌گلی"],["obsidian","مشکی، طلایی و یشمی"],["ocean","فیروزه‌ای و مرجانی"],["violet","بنفش، نعناعی و طلایی"],["sky-red","آبی آسمانی، قرمز و سفید"]];
 const key='nard-theme-v1';
 let index=0,spin=null;
 try{const saved=localStorage.getItem(key);const found=themes.findIndex(t=>t[0]===saved);if(found>=0)index=found}catch{}
 const apply=()=>{document.documentElement.dataset.nardTheme=themes[index][0];const label=document.getElementById('theme-label');if(label)label.textContent=themes[index][1];const button=document.getElementById('theme-die');if(button)button.setAttribute('aria-label','تغییر تم؛ تم فعلی: '+themes[index][1])};
 apply();
 document.addEventListener('DOMContentLoaded',()=>{
  apply();const button=document.getElementById('theme-die');if(!button)return;
  const cube=button.querySelector('.die-cube');
  // Rotate the actual six faces; the front-facing result persists after the animation.
  const faces=[[ -90,0],[0,180],[0,-90],[0,90],[0,0],[90,0]];
  let face=5;
  const pose=(n,x=0,y=0,scale=1)=>{
   const [rx,ry]=faces[n-1];
   return 'rotateX('+(-24+x)+'deg) rotateY('+(-34+y)+'deg) rotateX('+rx+'deg) rotateY('+ry+'deg) scale('+scale+')';
  };
  button.addEventListener('click',()=>{
   index=(index+1)%themes.length;
   try{localStorage.setItem(key,themes[index][0])}catch{}
   apply();
   if(cube){
    const previous=face;
    face=1+Math.floor(Math.random()*6);
    spin?.cancel();
    cube.style.transform=pose(face);
    if(typeof cube.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
     spin=cube.animate([{transform:pose(previous)},{transform:pose(face,180,180,1.13),offset:.48},{transform:pose(face,360,360)}],{duration:680,easing:'cubic-bezier(.22,.7,.25,1)'});
    }
   }
  });
 });
 addEventListener('pageshow',()=>{try{const found=themes.findIndex(t=>t[0]===localStorage.getItem(key));if(found>=0)index=found}catch{}apply()});
})();