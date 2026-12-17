// One WebGL context for all exhibits. Copy a frame only when that view changes.
import * as T from './vendor/three.module.min.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { figurine } from './figurines.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const surface = document.createElement('canvas');
const context = surface.getContext('webgl2', { alpha:true, antialias:true });
if (context) mount().catch(error => console.warn('3D gallery unavailable', error));

async function mount() {
  const renderer = new T.WebGLRenderer({canvas:surface, context, alpha:true, antialias:true});
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .92;
  const room = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  const env = pmrem.fromScene(room, .04, .1, 100, {size:64});
  room.dispose();
  pmrem.dispose();
  const scene = new T.Scene();
  scene.environment = env.texture;
  scene.environmentIntensity = .82;
  function light(color, power, x,y,z) {
    const lamp = new T.DirectionalLight(color,power);
    lamp.position.set(x,y,z);
    scene.add(lamp);
  }
  light(0xffe6bc, 2.15, -5,9,6);
  light(0xa6ebff, 1.8, 3,4,-6);
  light(0xffb05c, .7, 7,1,2);
  const views = [];
  const hero = document.querySelector('.exhibit');
  if (hero) {
    const {showpiece} = await import('./showpiece.js');
    add(hero, showpiece(), 'board');
  }
  const links = {tournament:'cup',league:'league',room:'friends',board:'cpu',leaderboard:'ranks'};
  for (const [url, type] of Object.entries(links)) {
    const link = document.querySelector('.choices a[href^="'+url+'.html"]:not(#resume-local)');
    if (link) add(link, figurine(type), type);
    const art = document.querySelector(({cup:'.cup',league:'.league .club-page-art',friends:'.room-page .club-page-art',ranks:'.rank-art'})[type] || '.no-model');
    if (art) add(art.parentElement, figurine(type), type, art);
  }
  const coin = document.querySelector('.shop-coin');
  if (coin) add(coin, figurine('coins'), 'coins');

  function add(host, model, type, original) {
    const board = type==='board';
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    canvas.className = original ? original.getAttribute('class')+' sculpture' : 'sculpture';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    host.dataset.model = type;
    host.prepend(canvas);
    const camera = new T.PerspectiveCamera(board?30:28,1,.1,80);
    const rig = new T.Group();
    rig.add(model);
    scene.add(rig);
    rig.visible=false;
    const view = {canvas,host,original};
    views.push(view);
    let angle=board?-.36:-.22, target=angle, pitch=board?.77:.19;
    let frame=0, last=0, roll=0;
    const dice = (model.userData.dice || []).map(mesh=>({mesh, y:mesh.position.y, start:mesh.rotation.clone()}));
    function paint(time) {
      frame=0;
      const w=canvas.clientWidth, h=canvas.clientHeight;
      if (!w || !h || context.isContextLost()) return;
      const scale=Math.min(devicePixelRatio,board?1.6:2,(board?1180:420)/w);
      const width=Math.round(w*scale),height=Math.round(h*scale);
      if (width!==canvas.width || height!==canvas.height) {
        canvas.width=width;
        canvas.height=height;
      }
      const dt=Math.min(100,time-last);
      last=time;
      angle += (target-angle)*(reduced.matches?1:1-Math.exp(-dt/86));
      rig.rotation.y=angle;
      if (roll) {
        const t=Math.min(1,(time-roll)/790);
        dice.forEach(({mesh,y,start,turn},i)=>{
          mesh.position.y=y+Math.sin(Math.PI*t)*(1.55+i*.42);
          mesh.rotation.x=start.x+((2+i)*Math.PI*2+turn)*(1-(1-t)**2);
          mesh.rotation.z=start.z+Math.PI*2*t;
          if(t===1) { start.x=(start.x+turn)%(2*Math.PI); mesh.rotation.copy(start); }
        });
        if(t===1) roll=0;
      }
      camera.aspect=w/h;
      const depth=5*Math.abs(Math.sin(angle))+3.5*Math.abs(Math.cos(angle));
      const d=board ? Math.max(18.9,depth*3.4,24.6/camera.aspect) : 8.3;
      camera.position.set(0,d*Math.sin(pitch),d*Math.cos(pitch));
      camera.lookAt(0,0,0);
      camera.updateProjectionMatrix();
      if(surface.width!==width || surface.height!==height) renderer.setSize(width,height,false);
      rig.visible=true;
      renderer.render(scene,camera);
      rig.visible=false;
      ctx.clearRect(0,0,width,height);
      ctx.drawImage(surface,0,0);
      host.classList.add('rendered');
      if(original) original.style.display='none';
      if(board) document.querySelector('.orbit').hidden=false;
      if(roll || Math.abs(target-angle)>.002) schedule();
    }
    function schedule(){ if(!frame) frame=requestAnimationFrame(paint); }
    new ResizeObserver(schedule).observe(canvas);
    if(board) {
      let drag;
      canvas.onpointerdown=e=>{
        canvas.setPointerCapture(e.pointerId);
        drag={x:e.clientX,angle};
      };
      canvas.onpointermove=e=>{
        if(!drag) return;
        target=drag.angle+(e.clientX-drag.x)*.009;
        schedule();
      };
      canvas.onlostpointercapture=()=>drag=null;
      document.querySelectorAll('[data-spin]').forEach(button=>button.onclick=()=>{
        target+=Number(button.dataset.spin)*Math.PI/4;
        schedule();
      });
      const toss=document.querySelector('[data-roll]');
      toss.onclick=()=>{
        if(roll) return;
        if(!reduced.matches) roll=performance.now();
        dice.forEach(d=>{
          d.turn=Math.PI/2*(1+Math.floor(Math.random()*3));
          if(!roll) d.start.x+=d.turn;
          if(!roll) d.mesh.rotation.copy(d.start);
        });
        schedule();
      };
    } else {
      const hover=original?canvas:host;
      for(const event of ['pointerenter','focus','pointerleave','blur']) {
        hover.addEventListener(event,()=>{
          if(reduced.matches) return;
          target=(event==='pointerenter' || event==='focus') ? .49 : -.22;
          schedule();
        });
      }
    }
  }
  surface.onwebglcontextlost=()=>{
    for(const {canvas,host,original} of views){
      host.classList.remove('rendered');
      canvas.remove();
      if(original) original.style.display='';
    }
    if(hero) document.querySelector('.orbit').hidden=true;
  };
}
