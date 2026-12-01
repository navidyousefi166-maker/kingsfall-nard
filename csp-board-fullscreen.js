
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
