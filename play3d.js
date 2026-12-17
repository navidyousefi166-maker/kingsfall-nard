// The DOM owns hit testing, counts, legal destinations and move animation.
const field = document.getElementById('field')
const toggle = document.createElement('button')
toggle.type = 'button'
toggle.id = 'table-mode'
toggle.textContent = 'سه‌بعدی'
toggle.setAttribute('aria-label','نمای سه‌بعدی')
document.querySelector('.board-nav').append(toggle)
let view

toggle.onclick = async () => {
  toggle.disabled = true
  try {
    if (view) {
      view.dispose()
      view = null
    } else {
      const [T, {RoundedBoxGeometry}] = await Promise.all([
        import('./vendor/three.module.min.js'), import('./vendor/RoundedBoxGeometry.js')
      ])
      view = createView(T, RoundedBoxGeometry)
    }
    toggle.setAttribute('aria-label',view?'تغییر به نمای دوبعدی':'تغییر به نمای سه‌بعدی')
    toggle.disabled = false
    toggle.textContent = view ? 'دوبعدی' : 'سه‌بعدی'
    try { localStorage.setItem('nard-board-view',view?'3d':'2d') } catch {}
  } catch {
    fallback()
  }
}

function fallback() {
  view?.dispose()
  view = null
  field.classList.remove('rendering')
  toggle.textContent = 'فقط دوبعدی'
  toggle.disabled = true
  toggle.setAttribute('aria-label','فقط نمای دوبعدی در دسترس است')
}

function createView(T, RoundedBoxGeometry) {
  const renderer = new T.WebGLRenderer({alpha:true,antialias:true})
  const canvas = renderer.domElement
  canvas.className = 'table-render'
  canvas.setAttribute('aria-hidden','true')
  canvas.addEventListener('webglcontextlost',fallback)
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1,1,1,-1,1,2000)
  camera.position.z = 1000
  const key = new T.DirectionalLight(0xffefd6,2.2)
  key.position.set(-4,6,7)
  const fill = new T.DirectionalLight(0xe4f6ff,1.3)
  fill.position.set(6,-2,3)
  scene.add(key,fill,new T.HemisphereLight(0xfffaff,0xd1dad9,1.4))

  // Turned checker with a recessed face and two rounded lips.
  const profile = [[0,-.12],[.45,-.12],[.49,-.095],[.5,-.06],[.5,.05],
    [.49,.085],[.46,.11],[.42,.12],[.39,.11],[.37,.08],[.36,.055],[.33,.05],
    [.315,.065],[.3,.07],[0,.07]]
  const triangle = new T.Shape()
  triangle.moveTo(-.45,0)
  triangle.lineTo(.45,0)
  triangle.lineTo(0,.92)
  triangle.closePath()
  const shapes = {
    piece:new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),48),
    strip:new RoundedBoxGeometry(1,1,1,2,.08),
    point:new T.ExtrudeGeometry(triangle,{depth:1,bevelEnabled:false}),
    shadow:new T.CircleGeometry(.5,40)
  }
  const materials = {}
  for (const name of ['ivory','onyx','light','dark','wood','rim']) {
    materials[name] = new T.MeshStandardMaterial({roughness:.36,metalness:.1})
  }
  materials.shadow = new T.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.32,depthWrite:false})
  const model = new T.Group()
  scene.add(model)
  function add(shape,material,x,y,z,w,h,d) {
    const mesh = new T.Mesh(shapes[shape],materials[material])
    mesh.position.set(x,y,z)
    mesh.scale.set(w,h,d)
    model.add(mesh)
    return mesh
  }
  let frame = 0
  function schedule() {
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0
      try { draw() } catch { fallback() }
    })
  }
  function draw() {
    const rect = field.getBoundingClientRect()
    const {width:w,height:h} = rect
    if (!w || !h) return
    if (canvas.parentNode !== field) field.append(canvas)
    if (!field.classList.contains('rendering')) field.classList.add('rendering')
    renderer.setPixelRatio(Math.min(2,devicePixelRatio))
    renderer.setSize(w,h,false)
    Object.assign(camera,{left:0,right:w,top:h,bottom:0})
    camera.updateProjectionMatrix()
    const style = getComputedStyle(field)
    const palette = {ivory:'piece-first',onyx:'piece-second',light:'point-light',dark:'point-dark',wood:'wood',rim:'rim'}
    for (const [name,token] of Object.entries(palette)) {
      const color = style.getPropertyValue('--nard-'+token).trim()
      if (color) materials[name].color.setStyle(color)
    }
    model.clear()
    const bar = field.querySelector('.captured-stack')?.getBoundingClientRect()
    if (bar) {
      const cx = bar.left-rect.left+bar.width/2
      add('strip','rim',cx,h/2,1,bar.width+2,h,2)
      add('strip','wood',cx,h/2,2,bar.width,h,3)
    }
    for (const point of field.querySelectorAll('.point')) {
      const r = point.getBoundingClientRect()
      const bottom = point.classList.contains('bottom')
      const mesh = add('point',point.classList.contains('alt')?'dark':'light',
        r.left-rect.left+r.width/2,bottom?rect.bottom-r.bottom:rect.bottom-r.top,0,r.width,r.height,1)
      if (!bottom) mesh.rotation.z = Math.PI
      for (const stone of point.querySelectorAll('.stone')) {
        if (stone.style.visibility === 'hidden') continue
        const s = stone.getBoundingClientRect()
        const x = s.left-rect.left+s.width/2
        const y = rect.bottom-s.top-s.height/2
        const d = Math.min(s.width,s.height)*.97
        add('shadow','shadow',x+d*.04,y-d*.06,1.1,d*1.04,d*.95,1)
        const piece = add('piece',stone.classList.contains('ivory')?'ivory':'onyx',
          x,y,d*.33+2,d,d,d)
        piece.rotation.x = Math.PI/2-.4
      }
    }
    renderer.render(scene,camera)
  }
  const resize = new ResizeObserver(schedule)
  resize.observe(field)
  const changes = new MutationObserver(schedule)
  changes.observe(field,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style']})
  changes.observe(document.documentElement,{attributes:true,attributeFilter:['data-nard-theme']})
  schedule()
  return {
    dispose() {
      resize.disconnect()
      changes.disconnect()
      cancelAnimationFrame(frame)
      canvas.removeEventListener('webglcontextlost',fallback)
      canvas.remove()
      field.classList.remove('rendering')
      for (const resource of [...Object.values(shapes),...Object.values(materials)]) resource.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    }
  }
}

let use3d = true
try { use3d = localStorage.getItem('nard-board-view') !== '2d' } catch {}
if (use3d) toggle.click()
