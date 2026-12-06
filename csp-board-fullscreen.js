
(()=>{
 const button=document.getElementById('landscape-fullscreen');
 const portrait=matchMedia('(orientation: portrait)');
 function update(){button.hidden=!portrait.matches||!document.documentElement.requestFullscreen||document.fullscreenEnabled===false}
 button.addEventListener('click',async()=>{
   try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();if(screen.orientation?.lock)await screen.orientation.lock('landscape')}catch{}update()
 });
 function unlock(){try{screen.orientation?.unlock?.()}catch{}}
 addEventListener('pagehide',unlock);
 addEventListener('pageshow',update);
 addEventListener('resize',update);
 document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)unlock();update()});
 update();
})();

/* Measure real grid dimensions instead of relying on container query units. */
(()=>{
 const field=document.getElementById('field'),layout=document.querySelector('.match-layout');
 if(!field||!layout)return;
 const portrait=matchMedia('(orientation: portrait)');
 const compact=matchMedia('(max-width: 700px)');
 const nativeRatio=typeof CSS!=='undefined'&&CSS.supports('aspect-ratio','1');
 const nativeDvh=typeof CSS!=='undefined'&&CSS.supports('height','100dvh');
 let frame=0;
 function measure(){
  frame=0;
  if(!nativeDvh){
   if(portrait.matches)layout.style.removeProperty('--nard-available-height');
   else{
    const viewport=window.visualViewport;
    const h=Math.floor(Math.min(window.innerHeight,viewport&&Math.abs(viewport.scale-1)<.01?viewport.height:window.innerHeight));
    if(h>0)layout.style.setProperty('--nard-available-height',h+'px');
   }
  }
  if(!nativeRatio)field.style.height=portrait.matches?(field.clientWidth/(compact.matches?1.4:1.75))+'px':'';
  const w=field.clientWidth,h=field.clientHeight;
  if(!w||!h)return;
  // 12 points, a .42-track center bar, and a 1.12-track bearing-off well.
  // Reserve space for five round checkers in either row, including shadows.
  const size=Math.max(1,Math.floor(Math.min(w/13.54*.94,(h/2-5)/5)));
  const next=size+'px';
  if(field.style.getPropertyValue('--nard-checker-size')!==next)field.style.setProperty('--nard-checker-size',next);
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(measure)}
 if(typeof ResizeObserver==='function')new ResizeObserver(schedule).observe(field);
 addEventListener('resize',schedule);addEventListener('orientationchange',schedule);addEventListener('pageshow',schedule);
 if(window.visualViewport)window.visualViewport.addEventListener('resize',schedule);
 measure();
})();
