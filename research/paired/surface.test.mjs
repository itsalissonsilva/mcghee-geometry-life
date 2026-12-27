import assert from 'node:assert/strict'
import {test} from 'node:test'
import {thumbnail,viewer} from './surface.mjs'

const identity=[[1,0,0],[0,1,0],[0,0,1]]
const seed={p:[0,0,0],parent:-1,r:1,t:0}
const pair={nodes:[seed,{p:[1,1,2],parent:0,r:.3,t:1}],links:[]}
function mock(){
  const ctx={
    createImageData(width,height){return {width,height,data:new Uint8ClampedArray(width*height*4)}},
    clearRect(){this.image=null},
    putImageData(image){this.image=image.data.slice()},
    arcs:0,paths:0,
    setLineDash(){},moveTo(){},lineTo(){},beginPath(){},fill(){},
    stroke(){this.paths++},
    arc(){this.arcs++}
  }
  const canvas={
    clientWidth:100,clientHeight:100,style:{},listeners:{},
    getContext(){return ctx},hasAttribute(){return false},
    addEventListener(key,fn){this.listeners[key]=fn},
    focus(){},setPointerCapture(){}
  }
  return {canvas,ctx}
}

test('a silhouette includes each projected sphere and its taper, even when their centers line up',()=>{
  const {canvas,ctx}=mock()
  for(const [x,y,z,r] of [[0,0,4,.4],[0,.68,3,.12],[0,.68,-3,.12],[1,2,4,.5],[2,0,0,1],[0,0,0,1.3]]){
    thumbnail(canvas,{nodes:[seed,{p:[x,y,z],r,parent:0}]},identity)
    const {width:w,height:h}=canvas
    const scale=.9*w/max(2,x+r+1,y+r+1,2*r)
    const x0=.5*(w-1-scale*(max(1,x+r)+min(-1,x-r)))
    const y0=.5*(h-1+scale*(max(1,y+r)+min(-1,y-r)))
    for(let i=0;i<ctx.image.length;i+=4){
      const u=((i/4)%w-x0)/scale,v=(y0-Math.floor(i/4/w))/scale
      const c=x*x+y*y-(r-1)**2,b=u*x+v*y+r-1
      const t=c>0?min(1,max(0,b/c)):2*b>c?1:0
      const distance=(u-t*x)**2+(v-t*y)**2-(1+t*(r-1))**2
      if(Math.abs(distance)<1e-7)continue
      assert.equal(ctx.image[i+3],distance<0?255:0)
    }
  }
})
const {min,max}=Math

test('duplicate contacts do not add volume and framing ignores translation',()=>{
  const {canvas,ctx}=mock()
  thumbnail(canvas,pair)
  const image=ctx.image
  const moved=pair.nodes.map(n=>({...n,p:n.p.map(v=>v+3)}))
  thumbnail(canvas,{nodes:moved,links:[[0,1]]})
  assert.deepEqual(ctx.image,image)
  assert.ok(image.some((v,i)=>i%4===0&&v>160))
  assert.ok(image.some((v,i)=>i%4===3&&v===0))
})

test('the inspector replays growth, exposes contacts and restores its initial view',t=>{
  let paint,observer
  t.mock.method(globalThis,'setTimeout',()=>1)
  const {canvas,ctx}=mock()
  const fake={
    requestAnimationFrame(fn){paint=fn;return 1},
    cancelAnimationFrame(){paint=null},
    ResizeObserver:class{observe(target){observer=target}disconnect(){observer=null}}
  }
  for(const key of Object.keys(fake)){
    const saved=Object.getOwnPropertyDescriptor(globalThis,key)
    t.after(()=>{if(saved)Object.defineProperty(globalThis,key,saved);else delete globalThis[key]})
    globalThis[key]=fake[key]
  }
  const v=viewer(canvas)
  v.set({...pair,links:[[0,1]]},identity)
  paint()
  const complete=ctx.image
  v.progress(0)
  paint()
  const count=d=>d.reduce((n,x,i)=>n+Number(i%4===3&&x===255),0)
  assert.ok(count(ctx.image)/ctx.image.length<count(complete)/complete.length)
  v.progress(1)
  v.mode('skeleton')
  paint()
  assert.equal(ctx.arcs,2)
  assert.equal(ctx.paths,4)
  v.mode('surface')
  canvas.listeners.pointerdown({pointerId:1,button:0,clientX:10,clientY:0})
  canvas.listeners.pointermove({pointerId:1,clientX:65,clientY:0})
  canvas.listeners.pointerup({pointerId:1})
  paint()
  assert.notDeepEqual(ctx.image,complete)
  v.reset()
  paint()
  assert.deepEqual(ctx.image,complete)
  v.destroy()
  assert.equal(observer,null)
  assert.equal(paint,null)
})
