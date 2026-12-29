// Open ocean at sunset: a wind sea with a long swell under it, and clouds lit from below.
//   ocean.html?sun=3&wind=13&swell=1.8&clouds=towering&cover=1&seed=4&start=0&exposure=0&shadows=.5
// sun: degrees above the horizon. wind: m/s. swell: metres. clouds: a kind from engine/src/clouds/kinds.js.
// exposure: stops over what the camera meters. shadows: how far dark water is lifted, 0 to 1.
import {three,world} from '../engine/browser.js'

const canvas=document.querySelector('canvas')
const status=document.querySelector('output')
const panel=document.querySelector('label')
const events=new AbortController()
const on=(target,name,listener)=>target.addEventListener(name,listener,{signal:events.signal})
const query=new URLSearchParams(location.search)
const number=(name,usual,low,high)=>{
  const v=Number(query.get(name)??usual)
  return Number.isFinite(v)?Math.min(high,Math.max(low,v)):usual
}

const SKIES=['sunset','fair','towering','streets','broken','mackerel','feathers','storm']
// Heaps low down for the sun to rim, small cells and ice above them to catch the colour.
const SUNSET={kind:'fair',heap:.5,spacing:2300,narrow:500,wide:3200,squat:.55,tall:1.15,base:1050,mid:.5,high:.55,wind:[4,2]}

async function start(){
  const [T,{createWorld,worldRenderer}]=await Promise.all([three(),world()])
  const degrees=Math.PI/180
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(55,1,.1,30000)
  camera.rotation.order='YXZ'
  camera.position.set(0,number('height',7,-30,2000),0)
  camera.rotation.set(number('pitch',2,-88,88)*degrees,number('yaw',0,-360,360)*degrees,0)

  // The sun goes down ahead, a little to the right.
  const sun=new T.DirectionalLight(0xffffff,3)
  const fill=new T.HemisphereLight(0xc4e0ff,0x24384a,1)
  let elevation=number('sun',3,-6,60)
  function placeSun(){
    const up=elevation*degrees,side=9*degrees
    sun.position.set(Math.sin(side)*Math.cos(up),Math.sin(up),-Math.cos(side)*Math.cos(up)).multiplyScalar(100)
  }
  placeSun()
  scene.add(sun,sun.target,fill)

  // The sea has a wind of its own, across the view and a little towards the eye.
  const speed=number('wind',12,0,28),across=[.8,.6]
  const swell=number('swell',1.6,0,8)
  const water={far:8192,ground:()=>-200,bodies:[{type:'sea',level:0,look:'ocean',fetch:3e5,
    wind:across.map(v=>v*speed),swell:swell?[{height:swell,period:11,towards:[-.35,.94],spread:14}]:[]}]}

  const seed=number('seed',4,0,1e6),cover=number('cover',1,0,2),since=number('start',0,0,1e6)
  const sky=name=>name==='sunset'?{...SUNSET,cover}:{kind:name,cover}
  let named=SKIES.includes(query.get('clouds'))?query.get('clouds'):'towering'
  // (The usual evening grade darkens whatever is near the eye, for lamplit streets. Here that is the sea.)
  const settings={atmosphere:'on',framequeue:2,expose:'camera',grade:'natural',
    tone:{curve:'luminance',contrast:number('contrast',1.1,.5,2),shadowRecovery:number('shadows',.5,0,1),highlightRecovery:number('highlights',.4,0,1)},
    cloudlayer:{...sky(named),seed,start:since}}
  const renderer=await worldRenderer({canvas,settings})
  let view
  function resize(){
    const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight)
    camera.aspect=w/h
    camera.updateProjectionMatrix()
    renderer.setSize(w,h,false)
    view?.resetHistory()
  }
  on(window,'resize',resize)
  resize()

  // Stops on top of the camera's own meter, which goes on following the light.
  // (A world that is given an exposure has no meter unless expose asks for it, and then nothing reads either.)
  const slider=panel.querySelector('input'),reading=panel.querySelector('span')
  let stops=0
  function expose(v){
    stops=Math.round(T.MathUtils.clamp(v,-4,4)*10)/10
    slider.value=stops
    reading.textContent=(stops>0?'+':'')+stops.toFixed(1)+' EV'
  }
  expose(number('exposure',0,-4,4))
  on(slider,'input',()=>expose(Number(slider.value)))
  on(slider,'change',()=>slider.blur())
  on(panel,'dblclick',()=>expose(0))

  const keys=new Set()
  const label=()=>{status.textContent=`Drag to look   ·   WASD, Q / E to move, Shift faster   ·   ↑ ↓ sun ${elevation.toFixed(1)}°   ·   − + exposure   ·   C clouds: ${named}   ·   H hide`}
  on(window,'keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(e.code.startsWith('Arrow'))e.preventDefault()
    keys.add(e.code)
    if(e.key==='-'||e.key==='_')expose(stops-.2)
    if(e.key==='='||e.key==='+')expose(stops+.2)
    if(e.repeat)return
    if(e.code==='KeyH')for(const o of [status,panel])o.classList.toggle('hidden')
    if(e.code==='KeyC'&&view?.setWeather){
      named=SKIES[(SKIES.indexOf(named)+1)%SKIES.length]
      view.setWeather(sky(named),{over:20})
      label()
    }
  })
  on(window,'keyup',e=>keys.delete(e.code))
  on(window,'blur',()=>keys.clear())
  on(canvas,'pointerdown',e=>canvas.setPointerCapture(e.pointerId))
  on(canvas,'pointermove',e=>{
    if(!(e.buttons&1))return
    camera.rotation.y-=e.movementX*.003
    camera.rotation.x=T.MathUtils.clamp(camera.rotation.x-e.movementY*.003,-1.54,1.54)
  })
  const held=(a,b)=>keys.has(a)-keys.has(b)
  function update(now,id,{delta}){
    const dt=Math.min(delta,.1),far=(keys.has('ShiftLeft')||keys.has('ShiftRight')?60:8)*dt
    camera.translateX(far*held('KeyD','KeyA'))
    camera.translateZ(far*held('KeyS','KeyW'))
    camera.position.y=T.MathUtils.clamp(camera.position.y+far*held('KeyE','KeyQ'),-30,3000)
    const turn=held('ArrowUp','ArrowDown')
    if(turn){
      elevation=T.MathUtils.clamp(elevation+3*turn*dt,-6,60)
      placeSun()
      label()
    }
  }
  function dispose(){
    events.abort()
    view?.dispose()
    renderer.dispose()
  }
  try{
    view=await createWorld({renderer,scene,camera,sun,fill,settings,water,exposure:()=>2**stops,update,onError:failed})
    on(window,'pagehide',e=>{if(!e.persisted)dispose()})
    label()
    view.start()
    if(query.has('debug'))window.view=view
  }catch(error){dispose();throw error}
}
function failed(error){
  console.error(error)
  status.classList.remove('hidden')
  status.textContent='Could not draw the ocean. Use Chrome with WebGPU, over https or on localhost. '+error.message
}
start().catch(failed)
