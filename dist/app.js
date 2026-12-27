'use strict'
const $ = selector => document.querySelector(selector)
const all = selector => Array.from(document.querySelectorAll(selector))
const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n))
const tau = Math.PI*2
const viewer=$('#viewer'), stage=$('.stage'), canvas=$('#shell'), cached=$('#cached')
const inputs=all('.control input')
let params, view, source = forms[0], preset, spun, mesh=false, zoom=1
let frame=0, timeout=0, worker=null, version=0

// The outer scale stays put during rotation. The tick marks give a fixed
// reference for comparing the silhouettes of two shells.
function instrument() {
  const guide=$('#guide')
  const size=guide.clientWidth
  if (!size) return
  const w=Math.round(size*Math.min(2,devicePixelRatio))
  if(guide.width===w && guide.height===w) return
  guide.width=guide.height=w
  const g=guide.getContext('2d')
  g.translate(w/2,w/2)
  g.scale(w/800,w/800)
  const brush=g.createRadialGradient(0,0,25,0,0,374)
  brush.addColorStop(0,'rgba(146,104,64,.19)')
  brush.addColorStop(.66,'rgba(117,104,79,.07)')
  brush.addColorStop(1,'rgba(1,5,8,0)')
  g.fillStyle=brush
  g.fillRect(-400,-400,800,800)
  let seed=64
  const random=()=>((seed=Math.imul(16807,seed)>>>0)/4294967296)
  for(let i=0;i<1800;i++){
    const x=random()*800-400, y=random()*800-400
    const f=Math.max(0,1-(x*x+y*y)/164000)
    g.fillStyle='rgba(251,216,167,'+f*random()*.62*clamp((295-Math.abs(y))/75,0,1)+')'
    g.beginPath()
    g.arc(x,y,random()**2*1.04+.19,0,tau)
    g.fill()
  }
  function line(x,y,u,v) {
    g.beginPath()
    g.moveTo(x,y)
    g.lineTo(u,v)
    g.stroke()
  }
  function circle(radius,alpha,dashes) {
    g.strokeStyle='rgba(199,186,160,'+alpha+')'
    g.setLineDash(dashes)
    g.beginPath()
    g.arc(0,0,radius,0,tau)
    g.stroke()
  }
  g.lineWidth=.85
  circle(256,.28,[])
  circle(201,.29,[3,6])
  circle(133,.23,[2,5])
  g.strokeStyle='#d7ceaf3d'
  g.setLineDash([3,6])
  line(-340,0,340,0)
  line(0,-292,0,292)
  g.setLineDash([])
  for(let i=0;i<180;i++) {
    const major=i%15===0
    g.strokeStyle=major?'#e0c49d74':'#ebe1cc43'
    line(256,0,major?267:i%5===0?263:260,0)
    g.rotate(tau/180)
  }
  g.strokeStyle='#f3ce9bac'
  for(let i=0;i<4;i++){
    line(-6,256,6,256)
    line(0,248,0,264)
    g.rotate(Math.PI/2)
  }
}
new ResizeObserver(instrument).observe($('#guide'))

// A cached view is available for each preset. Arbitrary orientations and
// growth rules share the same renderer, with a detailed pass after release.
function cancelRender() {
  version++
  cancelAnimationFrame(frame)
  clearTimeout(timeout)
  worker?.terminate()
  worker=null
  frame=0
}
function refine() {
  const size=clamp(Math.round(canvas.clientWidth * 1.45 * zoom),520,1040)
  const current=version
  function local() {
    if(current!==version)return
    canvas.width=canvas.height=Math.min(650,size)
    Shell.render(canvas,params,view,'detail',mesh)
  }
  if(typeof OffscreenCanvas==='undefined' || location.protocol==='file:') return local()
  try {
    worker=new Worker('detail.js')
    worker.onmessage=({data})=>{
      if(current===version){
        canvas.width=canvas.height=size
        canvas.getContext('2d').drawImage(data,0,0)
        worker.terminate()
        worker=null
      }
      data.close()
    }
    worker.onerror=local
    worker.postMessage({size,params,view,mesh})
  }catch{local()}
}
function draw() {
  if(frame)return
  cancelRender()
  frame=requestAnimationFrame(()=>{
    frame=0
    canvas.width=canvas.height=310
    Shell.render(canvas,params,view,'fast',mesh)
    cached.hidden=true
    canvas.hidden=false
    timeout=setTimeout(refine,180)
  })
}
function showCached() {
  cancelRender()
  const url='models/'+preset.id+'.png'
  const id=version
  const put=()=>{
    if(version!==id)return
    cached.src=url
    canvas.hidden=true
    cached.hidden=false
  }
  if(cached.getAttribute('src')===url) return put()
  cached.src='models/'+preset.id+'-small.png'
  canvas.hidden=true
  cached.hidden=false
  const high=new Image()
  high.onload=put
  high.src=url
}
function sync(){
  for (const input of inputs) {
    const value=params[input.id]
    input.value=value
    input.closest('.control').querySelector('output').textContent=value.toFixed(2)
    input.style.setProperty('--pos',((value-input.min)/(input.max-input.min))*100+'%')
  }
  all('.presets button').forEach((b,i)=>b.setAttribute('aria-pressed',preset===forms[i]))
  $('#specimen').textContent=(preset?.name||'Custom shell')+', '+(params.t?'helical':'flat')+' coil'
}
function showForm(f){
  params={...f}
  preset=forms.find(p=>p.id===f.id)
  source=preset||forms[0]
  spun=false
  mesh=false
  $('#mesh').setAttribute('aria-pressed','false')
  view=Shell.viewFor(params.t)
  magnify(1)
  sync()
  if(preset)showCached()
  else draw()
}
for(const f of forms) {
  const button=document.createElement('button')
  button.innerHTML='<img src="models/'+f.id+'-small.png" alt="">'+f.name
  button.onclick=()=>showForm(f)
  $('.presets').append(button)
}
inputs.forEach(input=>input.addEventListener('input',()=>{
  params[input.id]=input.valueAsNumber
  if(!spun && input.id==='t')view=Shell.viewFor(params.t)
  preset=null
  sync()
  draw()
}))
$('#reset').onclick=()=>showForm(source)
$('#shuffle').onclick=()=>{
  const rand=(a,b)=>+(a+Math.random()*(b-a)).toFixed(2)
  showForm({w:rand(1.27,3.9),d:rand(.08,.72),t:Math.random()<.32?0:rand(.35,3.7)})
}
function magnify(next) {
  zoom=clamp(next,.65,2.3)
  $('.instrument').style.setProperty('--zoom',zoom)
  $('.instrument').style.clipPath=zoom>1.085?'circle(49.6% at center)':'none'
  $('#bigger').disabled=zoom>=2.3
  $('#smaller').disabled=zoom<=.65
}
$('#bigger').onclick=()=>magnify(zoom*1.2)
$('#smaller').onclick=()=>magnify(zoom/1.2)
$('#mesh').onclick=()=>{
  mesh=!mesh
  $('#mesh').setAttribute('aria-pressed',mesh)
  if(!mesh && preset && !spun)showCached()
  else draw()
}
function expand(open){
  viewer.classList.toggle('expanded',open)
  for(const sibling of all('.bar,.intro,.parameters,.gallery'))sibling.inert=open
  const label=open?'Close expanded viewer':'Expand viewer'
  $('#focus').title=label
  $('#focus').setAttribute('aria-label',label)
  $('#focus use').setAttribute('href',open?'#collapse':'#expand')
  if(open)stage.focus({preventScroll:true})
  else $('#focus').focus({preventScroll:true})
}
$('#focus').onclick=()=>expand(!viewer.classList.contains('expanded'))
stage.addEventListener('wheel',e=>{
  if(e.ctrlKey)return
  e.preventDefault()
  magnify(zoom*Math.exp(-e.deltaY*.0014))
},{passive:false})
function rotate(dx,dy) {
  spun=true
  view.yaw+=dx
  view.pitch-=dy
  draw()
}
const pointers=new Map()
const distance=()=>{
  const [a,b]=pointers.values()
  return Math.hypot(a.x-b.x,a.y-b.y)
}
stage.onpointerdown=e=>{
  if(e.button!==0)return
  stage.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
}
stage.onpointermove=e=>{
  const p=pointers.get(e.pointerId)
  if(!p)return
  const pinch=pointers.size===2?distance():0
  const dx=e.clientX-p.x,dy=e.clientY-p.y
  p.x=e.clientX
  p.y=e.clientY
  if(pinch>0)magnify(zoom*distance()/pinch)
  else rotate(dx*.009,dy*.009)
}
stage.onlostpointercapture=e=>pointers.delete(e.pointerId)
stage.ondblclick=()=>{
  spun=false
  view=Shell.viewFor(params.t)
  magnify(1)
  if(preset && !mesh)showCached()
  else draw()
}
stage.onkeydown=e=>{
  const directions={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowDown:[0,.12],ArrowUp:[0,-.12]}
  if(directions[e.key]){
    e.preventDefault()
    rotate(...directions[e.key])
  }
  if(['+','='].includes(e.key))magnify(zoom*1.2)
  if(e.key==='-')magnify(zoom/1.2)
  if(e.key==='Home')stage.ondblclick()
}

const reader=$('#reader')
$('#notes').onclick=()=>{reader.showModal();reader.scrollTop=0}
$('#dismiss').onclick=()=>reader.close()
reader.onclick=e=>{if(e.target===reader||e.target.closest('a[href^="#"]'))reader.close()}
function hideTips() {
  for(const help of all('.help')){
    help.setAttribute('aria-expanded','false')
    help.closest('.control').querySelector('.tooltip').hidden=true
  }
}
document.addEventListener('click',e=>{
  const help=e.target.closest('.help')
  const show=help?.getAttribute('aria-expanded')==='false'
  hideTips()
  if(show){
    help.setAttribute('aria-expanded','true')
    help.closest('.control').querySelector('.tooltip').hidden=false
  }
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    hideTips()
    if(viewer.classList.contains('expanded'))expand(false)
  }
})

// The map keeps T at zero. Its boundary compares successive radii in
// the smooth model. It does not infer viability from the product W D.
const field=$('#field'),g=field.getContext('2d')
const examples=all('.examples button')
const X=d=>(d-.02)/.78, Y=w=>(4.5-w)/3.35
let pick={w:2.05,d:.38}, mapBase, plotWidth, plotHeight
const atlas=new Image()
atlas.onload=()=>makeMap()
atlas.src='models/atlas.png'
function makeMap(){
  if($('#map').hidden)return
  const width=plotWidth=field.clientWidth,height=plotHeight=field.clientHeight
  const ratio=Math.min(2,devicePixelRatio)
  field.width=Math.round(width*ratio)
  field.height=Math.round(height*ratio)
  const cx=d=>X(d)*width,cy=w=>Y(w)*height
  g.scale(ratio,ratio)
  g.fillStyle='#111b22'
  g.fillRect(0,0,width,height)
  const xs=[.1,.3,.5,.7],ys=[1.5,2.5,3.5,4.5]
  $('#axes').replaceChildren()
  function label(axis,val,pos) {
    const tag=document.createElement('span')
    tag.className=axis
    tag.textContent=val
    tag.style[axis==='x'?'left':'top']=pos*100+'%'
    $('#axes').append(tag)
  }
  g.strokeStyle='#c3e2f622'
  g.beginPath()
  for(const x of xs){
    label('x',x,X(x))
    g.moveTo(cx(x),0)
    g.lineTo(cx(x),height)
  }
  for(const y of ys){
    label('y',y,Y(y))
    g.moveTo(0,cy(y))
    g.lineTo(width,cy(y))
  }
  g.stroke()
  if(atlas.naturalWidth){
    const cell=atlas.naturalWidth/6
    const dim=Math.min(width/6,height/4)*.81
    g.save()
    g.filter='saturate(.52)'
    g.globalAlpha=.85
    for(let row=0;row<4;row++)for(let col=0;col<6;col++){
      const x=(col+.5)*width/6, y=(row+.5)*height/4
      g.drawImage(atlas,cell*col,cell*row,cell,cell,x-dim/2,y-dim/2,dim,dim)
    }
    g.restore()
  }
  g.beginPath()
  for(let i=0;i<=180;i++) {
    const d=1/4.5+(.8-1/4.5)*i/180
    g.lineTo(cx(d),cy(1/d))
  }
  g.setLineDash([6,5])
  g.strokeStyle='#f3ba80'
  g.lineWidth=1.7
  g.stroke()
  g.setLineDash([])
  g.lineTo(width,height);g.lineTo(0,height);g.lineTo(0,0)
  g.fillStyle='#db985412'
  g.fill()
  g.strokeStyle='#ffffff25'
  g.strokeRect(0,0,width,height)
  for(const b of examples.slice(0,3)) {
    g.beginPath()
    g.arc(cx(+b.dataset.d),Math.max(5,cy(+b.dataset.w)),5,0,tau)
    g.fillStyle='#7ee6db'
    g.fill()
    g.strokeStyle='#152530'
    g.stroke()
  }
  mapBase=document.createElement('canvas')
  mapBase.width=field.width
  mapBase.height=field.height
  mapBase.getContext('2d').drawImage(field,0,0)
  displayPoint()
}
let mapFrame=0
function displayPoint(){
  const {w,d}=pick
  const mult=Math.round(w*d*10000)/10000
  const cx=clamp(X(d)*plotWidth,5,plotWidth-5),cy=clamp(Y(w)*plotHeight,5,plotHeight-5)
  g.drawImage(mapBase,0,0,plotWidth,plotHeight)
  g.strokeStyle='#fff3df91'
  g.lineWidth=1
  g.beginPath()
  g.moveTo(0,cy);g.lineTo(cx,cy);g.lineTo(cx,plotHeight)
  g.stroke()
  g.beginPath()
  g.arc(cx,cy,7,0,tau)
  g.fillStyle='#f3ba80'
  g.fill()
  g.lineWidth=2
  g.strokeStyle='#101b22'
  g.stroke()
  g.beginPath()
  g.arc(cx,cy,11,0,tau)
  g.strokeStyle='#fff0de'
  g.stroke()
  $('#equation').textContent=w.toFixed(2)+' × '+d.toFixed(2)+' = '+mult
  $('#contact').textContent=mult>1?'Turns separate':mult<1?'Turns overlap':'Turns touch'
  $('#reason').textContent=mult>1?
    'The inner edge lies beyond the previous turn. Lower W or D until their product reaches 1 to close the gap.':
    mult<1?'The newest turn covers part of the previous one. Raise W or D until their product reaches 1 and the two edges just meet.':
    'The inner edge meets the outer edge of the previous turn. Every point on the dashed line satisfies W × D = 1.'
  let note='The dots mark approximate fossil and living examples. The dashed line describes contact in the smooth model.'
  for(const b of examples){
    const active=+b.dataset.w===w && +b.dataset.d===d
    b.setAttribute('aria-pressed',active)
    if(active)note={
      'Nautilus':'In the living Nautilus, the last turn wraps around much of the earlier shell, leaving little of the inner spiral visible.',
      'Crioceras':'Crioceras and Aphetoceras belonged to different lineages. Both evolved a similar loose spiral with gaps between the turns.',
      'Spiroceras':'The widely separated turns of Spiroceras resemble those of Goldringia, a nautiloid that lived much earlier.',
      'Just touching':'Hold D at 0.50 and use the up or down key to change W by one step. Watch a gap open or the turns begin to overlap.',
      'High drag':'McGhee reports a swimming efficiency score of 8 for this hypothetical shell. The lowest score among the actively swimming ammonoids in the study was 40.'
    }[b.textContent]
  }
  $('.example-text').textContent=note
  cancelAnimationFrame(mapFrame)
  mapFrame=requestAnimationFrame(()=>Shell.render($('#map-example'),{w,d,t:0,rib:0},Shell.viewFor(0),'thumb'))
}
function changePoint(w,d){
  pick={w:+clamp(w,1.15,4.5).toFixed(2),d:+clamp(d,.02,.8).toFixed(2)}
  displayPoint()
}
function place(e) {
  const r=field.getBoundingClientRect()
  const mx=e.clientX-r.left, my=e.clientY-r.top
  if(e.type==='pointerdown') {
    const near=examples.slice(0,3).find(({dataset:{w,d}})=>
      Math.hypot(mx-X(d)*r.width,my-Math.max(5,Y(w)*r.height))<13)
    if(near) return changePoint(+near.dataset.w,+near.dataset.d)
  }
  changePoint(4.5-my/r.height*3.35,.02+mx/r.width*.78)
}
field.onpointerdown=e=>{field.setPointerCapture(e.pointerId);place(e)}
field.onpointermove=e=>{if(field.hasPointerCapture(e.pointerId))place(e)}
field.onkeydown=e=>{
  const key={ArrowUp:[1,0],ArrowDown:[-1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key]
  if(!key)return
  e.preventDefault()
  const s=e.shiftKey ? .1 : .01
  changePoint(pick.w+key[0]*s,pick.d+key[1]*s)
}
for(const b of examples) {
  b.onclick=()=>changePoint(+b.dataset.w,+b.dataset.d)
  b.onkeydown=field.onkeydown
}
new ResizeObserver(makeMap).observe(field)
$('#load-form').onclick=()=>{
  const equivalent=forms.find(f=>f.w===pick.w && f.d===pick.d && f.t===0)
  showForm(equivalent||{...pick,t:0,rib:0})
  location.hash='explorer'
}
function route(){
  const id=['map','landscape'].includes(location.hash.slice(1))?location.hash.slice(1):'explorer'
  if(reader.open)reader.close()
  if(viewer.classList.contains('expanded'))expand(false)
  for(const el of all('main>section'))el.hidden=el.id!==id
  for(const a of all('nav a')){
    if(a.hash==='#'+id)a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
  if(id==='map'){
    pick={w:params.w,d:params.d}
    makeMap()
  }
  if(id==='landscape')window.initLandscape()
  window.scrollTo(0,0)
}
window.addEventListener('hashchange',route)
showForm(forms[0])
route()
