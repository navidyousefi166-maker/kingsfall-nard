(()=>{
 const themes=[["emerald","زمرد و طلا"],["sapphire","یاقوت کبود و مسی"],["ruby","شرابی و سبز مریم‌گلی"],["obsidian","مشکی، طلایی و یشمی"],["ocean","فیروزه‌ای و مرجانی"],["violet","بنفش، نعناعی و طلایی"],["sky-red","آبی آسمانی، قرمز و سفید"]];
 const key='nard-theme-v1';
 let index=0,spin=null;
 try{const saved=localStorage.getItem(key);const found=themes.findIndex(t=>t[0]===saved);if(found>=0)index=found}catch{}
 const apply=()=>{document.documentElement.dataset.nardTheme=themes[index][0];const label=document.getElementById('theme-label');if(label)label.textContent=themes[index][1];const button=document.getElementById('theme-die');if(button)button.setAttribute('aria-label','تغییر تم؛ تم فعلی: '+themes[index][1])};
 apply();
 document.addEventListener('DOMContentLoaded',()=>{
  apply();const button=document.getElementById('theme-die');if(!button)return;
  const cube=button.querySelector('.die-cube');
  button.addEventListener('click',()=>{
   index=(index+1)%themes.length;
   try{localStorage.setItem(key,themes[index][0])}catch{}
   apply();
   if(cube&&typeof cube.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    spin?.cancel();
    spin=cube.animate([{transform:'rotateX(-24deg) rotateY(-34deg)'},{transform:'rotateX(170deg) rotateY(160deg) scale(1.13)',offset:.48},{transform:'rotateX(336deg) rotateY(326deg)'}],{duration:680,easing:'cubic-bezier(.22,.7,.25,1)'});
   }
  });
 });
 addEventListener('pageshow',()=>{try{const found=themes.findIndex(t=>t[0]===localStorage.getItem(key));if(found>=0)index=found}catch{}apply()});
})();