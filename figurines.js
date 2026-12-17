import * as T from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

// Bake the little ornaments together. Each finish costs one draw per figure.
export function figurine(kind) {
  const finishes = new Map();
  const gold = 0xffba44, pale = 0xffe6a3, jade = 0x009988, ruby = 0xbf1845;
  const ivory = 0xfff0cc, ink = 0x102336, bronze = 0x99501c, light = 0x50fff1;
  function piece(geo, color, x=0, y=0, z=0, rx=0, ry=0, rz=0) {
    if (!finishes.has(color)) finishes.set(color, []);
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    finishes.get(color).push(geo.index ? geo.toNonIndexed() : geo);
  }
  function bead(c,x,y,z,r,h=r,d=r) {
    piece(new T.SphereGeometry(1,24,16).scale(r,h,d),c,x,y,z);
  }
  function ring(c,x,y,z,r,w,rx=Math.PI/2) {
    piece(new T.TorusGeometry(r,w,8,40),c,x,y,z,rx);
  }
  function turned(c,x,y,z,profile) {
    piece(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),40),c,x,y,z);
  }
  function relief(c,points,s,x,y,z,depth=.12,angle=0) {
    const shape = new T.Shape(points.map(([a,b])=>new T.Vector2(a*s,b*s)));
    shape.closePath();
    piece(new T.ExtrudeGeometry(shape,{depth,bevelSegments:2,bevelSize:.034,bevelThickness:.033}),c,x,y,z,0,0,angle);
  }
  function box(c,w,h,d,x,y,z,r=.09) {
    piece(new RoundedBoxGeometry(w,h,d,2,r),c,x,y,z);
  }
  const star = Array.from({length:10},(_,i)=>{
    const a=i*Math.PI/5, r=i%2?.47:1;
    return [Math.sin(a)*r,Math.cos(a)*r];
  });
  if(kind==='cup') {
    turned(ink,0,0,0,[[0,-1.5],[.82,-1.5],[.82,-1.38],[.65,-1.12],[0,-1.12]]);
    ring(gold,0,-1.43,0,.81,.06);
    turned(gold,0,0,0,[[0,-1.16],[.64,-1.16],[.64,-1.04],[.3,-.93],[.16,-.77],[.16,-.58],[.28,-.38],[.62,-.17],[.8,.07],[.95,.56],[1,1.18],[.88,1.18],[.84,.61],[.64,.21],[0,.06]]);
    ring(pale,0,1.16,0,.98,.075);
    ring(pale,0,-.45,0,.24,.065);
    for(const side of [-1,1]) {
      const curve = new T.CatmullRomCurve3([[.9,.92],[1.43,.97],[1.39,.42],[.73,-.03]].map(([x,y])=>new T.Vector3(x*side,y,0)));
      piece(new T.TubeGeometry(curve,24,.096,10),gold);
    }
    bead(jade,0,.59,.93,.41,.41,.095);
    ring(pale,0,.59,.94,.41,.045,0);
    relief(pale,star,.26,0,.59,1.02,.04);
  } else if(kind==='league') {
    for(const side of [-1,1]) {
      relief(ivory,[[-.12,-1.42],[.12,-1.42],[.12,1.67],[0,2.1],[-.12,1.67]],1,0,0,-.31,.1,.76*side);
      relief(gold,[[-.43,-1.26],[.43,-1.26],[.38,-1.42],[.09,-1.42],[.09,-1.96],[-.09,-1.96],[-.09,-1.42],[-.38,-1.42]],1,0,0,-.35,.2,.76*side);
    }
    const shield=[[0,1.34],[1.19,.87],[1.09,-.34],[.79,-.89],[0,-1.47],[-.79,-.89],[-1.09,-.34],[-1.19,.87]];
    relief(gold,shield,1,0,0,-.13,.34);
    relief(ruby,shield,.86,0,0,.22);
    relief(gold,star,.61,0,.04,.36);
    bead(pale,0,.04,.51,.11);
  } else if(kind==='friends') {
    for(const side of [-1,1]) {
      const c=side===1?ivory:jade, x=side*.73, z=side*.31,y=side*.18;
      turned(c,x,y,z,[[0,-1.22],[.72,-1.22],[.72,-1.04],[.62,-.9],[.39,-.76],[.24,-.36],[.23,-.05],[.45,.08],[.45,.21],[0,.25]]);
      bead(c,x,y+.74,z,.58);
      ring(gold,x,y+.15,z,.46,.075);
      ring(gold,x,y-1.18,z,.72,.057);
    }
  } else if(kind==='cpu') {
    box(ivory,2.66,1.94,1.62,0,.03,0,.56);
    box(gold,2.31,1.37,.37,0,.04,.69,.19);
    box(ink,2.17,1.23,.38,0,.04,.73,.19);
    for(const side of [-1,1]) {
      bead(light,side*.5,.1,.93,.135,.235,.055);
      box(gold,.35,.92,.89,side*1.38,.03,0,.16);
      bead(jade,side*1.55,.03,0,.1,.32,.32);
    }
    piece(new T.TubeGeometry(new T.QuadraticBezierCurve3(new T.Vector3(-.2,-.18,.93),new T.Vector3(0,-.4,.93),new T.Vector3(.2,-.18,.93)),12,.034,8),light);
    box(gold,.12,.43,.12,0,1.19,0);
    bead(ruby,0,1.52,0,.22);
    box(jade,1.75,.65,1.09,0,-1.2,0,.28);
    bead(pale,0,-1.22,.55,.13);
  } else if(kind==='ranks') {
    const outline=[[-1.1,-.95],[-1.54,.8],[-.71,.15],[0,1.27],[.71,.15],[1.54,.8],[1.1,-.95]];
    relief(gold,outline,1,0,0,-.38,.72);
    for(const [x,y] of [outline[1],outline[3],outline[5]]) bead(pale,x,y,0,.16);
    box(pale,2.32,.37,.93,0,-.93,0,.13);
    for(const x of [-.84,-.42,0,.42,.84]) bead(x?jade:ruby,x,-.93,.48,.105);
    const gem=[[0,.46],[.34,0],[0,-.46],[-.34,0]];
    relief(pale,gem,1,0,-.04,.37);
    relief(ruby,gem,.74,0,-.04,.5);
  } else if(kind==='coins') {
    for(let i=0;i<5;i++) {
      const y=i*.37-1.27;
      piece(new T.CylinderGeometry(1,1,.35,40),bronze,-.45,y,0);
      ring(gold,-.45,y+.12,0,.99,.058);
      ring(gold,-.45,y-.12,0,.99,.058);
    }
    piece(new T.CylinderGeometry(1.02,1.02,.31,40),gold,.61,-.3,1.05,Math.PI/2);
    ring(pale,.61,-.3,1.2,.95,.064,0);
    ring(bronze,.61,-.3,1.2,.73,.034,0);
    relief(pale,star,.55,.61,-.3,1.21);
  }
  const model = new T.Group();
  for(const [color,parts] of finishes) {
    const metal=[gold,pale,bronze].includes(color);
    const material=new T.MeshStandardMaterial({color,metalness:metal?.75:.18,roughness:metal?.26:.22,emissive:color===light?light:0});
    const geo=new T.BufferGeometry();
    for(const name of ['position','normal']) {
      const data=new Float32Array(parts.reduce((n,p)=>n+p.attributes[name].array.length,0));
      let offset=0;
      for(const p of parts) {
        const chunk=p.attributes[name].array;
        data.set(chunk,offset);
        offset+=chunk.length;
      }
      geo.setAttribute(name,new T.BufferAttribute(data,3));
    }
    model.add(new T.Mesh(geo,material));
  }
  const bounds=new T.Box3().setFromObject(model);
  const center=bounds.getCenter(new T.Vector3());
  model.children.forEach(mesh=>mesh.position.sub(center));
  const size=bounds.getSize(new T.Vector3());
  model.scale.setScalar(3.35/Math.max(size.x,size.y,size.z));
  return model;
}
