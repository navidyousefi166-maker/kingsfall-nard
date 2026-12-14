import * as T from './vendor/three.module.min.js'
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js'

const pi = Math.PI
const step = 4.5 / 6
const column = i => (i - 5.5) * step + (i < 6 ? -.2 : .2)

// Paint the inlaid playing surface once, including shadows of fixed pieces.
function marquetry(stones) {
  const tile = document.createElement('canvas')
  tile.width = 1880
  tile.height = 1280
  const c = tile.getContext('2d')
  c.translate(940, 640)
  c.scale(200, 200)
  c.lineWidth=.014
  const field = c.createLinearGradient(-5,-3,5,3)
  ;['#16534f','#123b39','#082929','#15514c'].forEach((v,i)=>field.addColorStop(i/3,v))
  c.fillStyle = field
  c.fillRect(-4.7,-3.2,9.4,6.4)
  // Fine combed grain, repeatable for visual comparisons.
  for(let i=0;i<1250;i++){
    c.fillStyle = i%2 ? '#f5cb8210' : '#00000017'
    c.fillRect(-4.7,3.2*Math.sin(i*139),9.4,.002+.003*Math.cos(i))
  }
  function star(r, color){
    c.fillStyle=color
    c.beginPath()
    for(let i=0;i<16;i++){
      const a=i*pi/8, d=i%2?r*.52:r
      c.lineTo(d*Math.cos(a),d*Math.sin(a))
    }
    c.closePath()
    c.fill()
  }
  for(const side of [-1,1]){
    c.save()
    c.scale(side,side)
    c.translate(2.45,0)
    c.strokeStyle='#e3b764'
    c.lineWidth=.014
    c.strokeRect(-2.2,-3.15,4.4,6.3)
    for(let i=0;i<12;i++){
      c.rotate(pi/12)
      c.strokeStyle='#f0bd5a58'
      c.strokeRect(-.46,-.46,.92,.92)
    }
    star(.52,'#d7aa5b')
    star(.44,'#11403f')
    star(.26,'#d7aa5b')
    star(.19,'#893633')
    c.restore()
    for(let i=0;i<12;i++){
      c.save()
      c.translate(column(i),side*3.13)
      c.scale(1,-side)
      const pale=(i%2===0)===(side>0)
      c.beginPath()
      c.moveTo(-.33,0)
      c.lineTo(.33,0)
      c.lineTo(0,2.53)
      c.closePath()
      const pearl=c.createLinearGradient(-.3,0,.26,2)
      pearl.addColorStop(0,pale?'#d4ad71':'#69232a')
      pearl.addColorStop(.55,pale?'#fff0c8':'#ad4340')
      pearl.addColorStop(1,pale?'#e1ba7c':'#5e191f')
      c.fillStyle=pearl
      c.fill()
      c.strokeStyle='#e2b569'
      c.stroke()
      c.translate(0,.35)
      star(.17,pale?'#85512f':'#ebc57c')
      c.restore()
    }
  }
  for(const x of [-4.7,-.2,.2,4.7]){
    const fade=c.createLinearGradient(x,0,x-Math.sign(x)*(Math.abs(x)>1?.28:-.28),0)
    fade.addColorStop(0,'#000a')
    fade.addColorStop(1,'#0000')
    c.fillStyle=fade
    c.fillRect(x,-3.2,-Math.sign(x)*(Math.abs(x)>1?.28:-.28),6.4)
  }
  for(const {x,z} of stones){
    const g=c.createRadialGradient(x+.025,z+.06,.215,x+.025,z+.06,.42)
    g.addColorStop(0,'#000e')
    g.addColorStop(1,'#0000')
    c.fillStyle=g
    c.fillRect(x-.45,z-.45,.96,.96)
  }
  const map=new T.CanvasTexture(tile)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}

export function showpiece(){
  const root=new T.Group()
  const material=(color,roughness=.24,metalness=.1)=>new T.MeshStandardMaterial({color,roughness,metalness})
  const teal=material(0x093632), gold=material(0xe5ae56,.24,.78)
  const ivory=material(0xffedc4,.2), red=material(0x99142a,.19,.23)
  const ink=material(0x1d1011,.35)
  function add(geometry,finish,x,y,z,parent=root){
    const mesh=new T.Mesh(geometry,finish)
    mesh.position.set(x,y,z)
    parent.add(mesh)
    return mesh
  }
  function instances(geometry,finish,points,parent=root){
    const batch=new T.InstancedMesh(geometry,finish,points.length)
    const matrix=new T.Matrix4()
    points.forEach(([x,y,z],i)=>batch.setMatrixAt(i,matrix.makeTranslation(x,y,z)))
    parent.add(batch)
  }
  const box=(w,h,d,r)=>new RoundedBoxGeometry(w,h,d,2,r)
  add(box(10,.39,7,.08),teal,0,-.2,0)
  add(box(10.01,.035,7.01,.015),gold,0,-.24,0)
  const sides=[-1,1]
  for(const [w,d,x,z] of [[10,.31,0,3.35],[.31,6.46,4.85,0]]){
    const ends=sides.map(i=>[i*x,.09,i*z])
    instances(box(w,.22,d,.04),teal,ends)
    instances(box(x?.05:w,.015,z?.05:d,.006),gold,ends.map(([a,,b])=>[a,.201,b]))
  }
  add(box(.4,.22,6.43,.04),teal,0,.09,0)
  instances(box(.025,.01,6.36,.004),gold,sides.map(i=>[i*.13,.2,0]))
  instances(box(.44,.07,.45,.025),gold,sides.map(i=>[0,.201,i*2.7]))
  instances(box(.57,.31,.05,.024),gold,[-4.55,-.65,.65,4.55].flatMap(x=>sides.map(i=>[x,-.06,i*3.5])))
  const stones=[]
  for(const side of sides){
    for(const [i,count,light] of [[0,2,true],[5,4,false],[7,3,false],[11,4,true],[2,1,true],[9,1,false]]){
      for(let j=0;j<count;j++){
        stones.push({x:column(i),z:side*(2.84-j*.627),light:light===(side>0)})
      }
    }
  }
  const felt=material(0xffffff,.44)
  felt.map=marquetry(stones)
  add(new T.PlaneGeometry(9.4,6.4),felt,0,0,0).rotation.x=-pi/2
  const profile=[[0,0],[.269,0],[.29,.009],[.304,.028],[.304,.135],[.295,.154],[.273,.164],[.25,.164],[.232,.149],[.214,.145],[0,.145]]
  const checker=new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),48)
  for(const light of [true,false]){
    instances(checker,light?ivory:red,stones.filter(p=>p.light===light).map(({x,z})=>[x,.002,z]))
  }
  for(const [r,y] of [[.304,.077],[.245,.164]]){
    const ring=new T.TorusGeometry(r,.009,6,48).rotateX(pi/2)
    instances(ring,gold,stones.map(({x,z})=>[x,y,z]))
  }
  const pip=new T.SphereGeometry(.065,12,8)
  const cube=box(.79,.79,.79,.108)
  const face=[[],[[0,0]],[[-1,1],[1,-1]],[[-1,1],[0,0],[1,-1]],[[-1,1],[1,-1],[1,1],[-1,-1]]]
  face.push([...face[4],[0,0]],[...face[4],[-1,0],[1,0]])
  root.userData.dice=sides.map((i,k)=>{
    const die=new T.Group()
    root.add(die)
    die.position.set(2.1+i*.61,.398,i*.16)
    die.rotation.y=i*.31
    add(cube,ivory,0,0,0,die)
    const dots=[]
    const faces=k?[2,5,3,4,1,6]:[3,4,5,2,1,6]
    faces.forEach((value,index)=>{
      for(const [u,v] of face[value]){
        const point=[u*.197,v*.197]
        point.splice(Math.floor(index/2),0,index%2?-.344:.344)
        dots.push(point)
      }
    })
    instances(pip,ink,dots,die)
    const shadow=add(new T.PlaneGeometry(.81,.81),new T.MeshBasicMaterial({color:0,transparent:true,opacity:.46,depthWrite:false}),die.position.x+.028,.003,die.position.z+.038)
    shadow.rotation.order='YXZ'
    shadow.rotation.set(-pi/2,die.rotation.y,0)
    return die
  })
  return root
}
