'use strict'
const $ = selector => document.querySelector(selector)
const all = selector => Array.from(document.querySelectorAll(selector))
const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n))
const tau = Math.PI*2
const viewer=$('#viewer'), stage=$('.stage'), canvas=$('#shell'), cached=$('#cached')
let inputs=[],family,group,section
const memory={}, maps={}, names={shell:'explorer',plant:'plants',bryo:'bryozoans'}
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
    Bio.render(canvas,family,params,view,'detail',mesh)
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
    worker.postMessage({size,family,params,view,mesh})
  }catch{local()}
}
function draw() {
  if(frame)return
  cancelRender()
  frame=requestAnimationFrame(()=>{
    frame=0
    canvas.width=canvas.height=family==='shell'?310:430
    Bio.render(canvas,family,params,view,'fast',mesh)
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
    const display=Bio.format(input.id,value)
    input.value=value
    input.setAttribute('aria-valuetext',display)
    input.closest('.control').querySelector('output').textContent=display
    input.style.setProperty('--pos',((value-input.min)/(input.max-input.min))*100+'%')
  }
  all('.presets button').forEach((b,i)=>b.setAttribute('aria-pressed',preset===group.presets[i]))
  let description=group.intro
  if(family==='plant'){
    const p=Growth.model(family,params)
    description='This leafless plant carries <strong>'+p.tips+' spore capsules</strong> at a mean height of <strong>'+p.mean.toFixed(2)+' stem lengths</strong>. Widen the forks to see how the tips spread.'
  } else if(family==='bryo'){
    const colony=Growth.model(family,params)
    description='Tiny filter feeders live along a spiral with <strong>'+colony.tips+' branch tips</strong>. Each turn rises <strong>'+colony.rise.toFixed(2)+' units</strong>, leaving gaps for water to pass through.'
  }
  $('.intro p').innerHTML=description
  $('#specimen').textContent=(preset?.name||'Custom '+group.singular)+'. '+(family==='shell'?(params.t?'Helical':'Flat')+' coil':$('.intro p').textContent)
}
function paintExplorer(){
  sync()
  magnify(zoom)
  $('#mesh').setAttribute('aria-pressed',mesh)
  if(preset&&!mesh&&!spun)showCached()
  else draw()
}
function showForm(f){
  params={...f}
  preset=group.presets.find(p=>p.id===f.id)
  source=preset||group.presets[0]
  spun=false
  mesh=false
  view=Bio.view(family,params)
  zoom=1
  paintExplorer()
}
function controls(){
  const ranges=$('.ranges')
  ranges.replaceChildren()
  for(const [key,symbol,label,lo,hi,step,tip] of group.controls){
    const control=document.createElement('div')
    control.className='control'
    control.innerHTML=`
      <label for="${key}"><i>${symbol}</i> ${label}</label>
      <button class="help" aria-label="About ${label.toLowerCase()}" aria-expanded="false" aria-controls="${key}-tip"><svg><use href="#info"/></svg></button>
      <output for="${key}"></output>
      <input id="${key}" type="range" min="${lo}" max="${hi}" step="${step}" aria-describedby="${key}-tip">
      <div id="${key}-tip" class="tooltip" role="tooltip" hidden>${tip}</div>`
    ranges.append(control)
  }
  inputs=all('.control input')
  inputs.forEach(input=>input.addEventListener('input',()=>{
    params[input.id]=input.valueAsNumber
    if(!spun && input.id==='t')view=Bio.view(family,params)
    preset=null
    maps[family]=null
    sync()
    draw()
  }))
  $('#main-title').innerHTML=group.title
  $('.gallery h2').textContent=group.gallery
  stage.setAttribute('aria-label','3D '+group.singular+'. Drag or use arrow keys to rotate. Use plus and minus to zoom.')
  $('.presets').replaceChildren()
  for(const f of group.presets) {
    const button=document.createElement('button')
    button.innerHTML='<img src="models/'+f.id+'-small.png" alt="">'+f.name
    button.onclick=()=>{maps[family]=null;showForm(f)}
    $('.presets').append(button)
  }
}
$('#reset').onclick=()=>{maps[family]=null;showForm(source)}
$('#shuffle').onclick=()=>{
  maps[family]=null
  const rand=(a,b)=>+(a+Math.random()*(b-a)).toFixed(2)
  if(family==='shell')showForm({w:rand(1.27,3.9),d:rand(.08,.72),t:Math.random()<.32?0:rand(.35,3.7)})
  else if(family==='plant')showForm({angle:Math.round(rand(9,60)),twist:Math.round(rand(0,90)),prob:rand(.39,1)})
  else showForm({lean:Math.round(rand(12,90)),pitch:rand(.06,.38),spacing:Math.round(rand(12,42))})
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
  view.pitch+=dy*(family==='shell'?-1:1)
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
  view=Bio.view(family,params)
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

// Two-dimensional slices through the growth rules. Grid coordinates stay
// continuous for pointer input, then snap to the explorer's control steps.
const field=$('#field'),g=field.getContext('2d')
let pick, mapBase, plotWidth, plotHeight, atlas, mapFrame=0
const art={}
function fraction(i,value) {
  const [,,,lo,hi]=group.dimensions[i]
  return (value-lo)/(hi-lo)
}
const X=x=>fraction(0,x), Y=y=>1-fraction(1,y)
function mapSetup(){
  const [x,y]=group.xy
  pick=maps[family]||{...group.fixed,[x]:params[x],[y]:params[y]}
  $('#map-title').innerHTML=group.mapTitle
  $('#map-title+p').textContent=group.mapText
  const key=$('.map-key')
  key.children[0].hidden=family!=='shell'
  key.children[1].textContent=group.key
  field.setAttribute('aria-label',group.label+' form map. Use arrow keys to change '+group.axis.join(' and ')+'. Hold Shift for larger steps.')
  for(const [i,el] of [$('.xtitle'),$('.ytitle')].entries()){
    const [,symbol,label]=group.dimensions[i]
    el.innerHTML=label+' <i>'+symbol+'</i>'
  }
  $('.examples').replaceChildren()
  for(const [name,a,b] of group.examples){
    const btn=document.createElement('button')
    btn.textContent=name
    btn.onclick=()=>changePoint(a,b)
    btn.onkeydown=field.onkeydown
    $('.examples').append(btn)
  }
  if(!art[family]){
    const file=art[family]=new Image()
    file.onload=()=>{if(atlas===file)makeMap()}
    file.src='models/'+(family==='shell'?'':family+'-')+'atlas.png'
  }
  atlas=art[family]
  makeMap()
}
function dotExamples(){
  return group.examples.slice(0,family==='shell'?3:group.examples.length)
}
function makeMap(){
  if($('#map').hidden||!pick)return
  const width=plotWidth=field.clientWidth,height=plotHeight=field.clientHeight
  const ratio=Math.min(2,devicePixelRatio)
  field.width=Math.round(width*ratio)
  field.height=Math.round(height*ratio)
  const cx=d=>X(d)*width,cy=w=>Y(w)*height
  g.scale(ratio,ratio)
  g.fillStyle='#111111'
  g.fillRect(0,0,width,height)
  const [xs,ys]=group.ticks
  $('#axes').replaceChildren()
  function label(axis,val,pos) {
    const tag=document.createElement('span')
    tag.className=axis
    const id=group.xy[axis==='x'?0:1]
    tag.textContent=family==='shell'?val:Bio.format(id,val)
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
    g.filter=family==='shell'?'saturate(.52)':'none'
    g.globalAlpha=family==='shell' ? .85 : .94
    for(let row=0;row<4;row++)for(let col=0;col<6;col++){
      const x=(col+.5)*width/6, y=(row+.5)*height/4
      g.drawImage(atlas,cell*col,cell*row,cell,cell,x-dim/2,y-dim/2,dim,dim)
    }
    g.restore()
  }
  if(family==='shell'){
    g.beginPath()
    for(let i=0;i<=180;i++) {
      const d=1/4.5+(.8-1/4.5)*i/180
      g.lineTo(cx(d),cy(1/d))
    }
    g.setLineDash([6,5])
    g.strokeStyle='#ffffff'
    g.lineWidth=1.7
    g.stroke()
    g.setLineDash([])
    g.lineTo(width,height);g.lineTo(0,height);g.lineTo(0,0)
    g.fillStyle='#db985412'
    g.fill()
  }
  g.strokeStyle='#ffffff25'
  g.strokeRect(0,0,width,height)
  for(const [,a,b] of dotExamples()) {
    g.beginPath()
    g.arc(clamp(cx(a),5,width-5),clamp(cy(b),5,height-5),5,0,tau)
    g.fillStyle='#bcbcbc'
    g.fill()
    g.strokeStyle='#161616'
    g.stroke()
  }
  mapBase=document.createElement('canvas')
  mapBase.width=field.width
  mapBase.height=field.height
  mapBase.getContext('2d').drawImage(field,0,0)
  displayPoint()
}
function displayPoint(){
  const [x,y]=group.xy,a=pick[x],b=pick[y]
  const cx=clamp(X(a)*plotWidth,5,plotWidth-5),cy=clamp(Y(b)*plotHeight,5,plotHeight-5)
  g.drawImage(mapBase,0,0,plotWidth,plotHeight)
  g.strokeStyle='#fff3df91'
  g.lineWidth=1
  g.beginPath()
  g.moveTo(0,cy);g.lineTo(cx,cy);g.lineTo(cx,plotHeight)
  g.stroke()
  g.beginPath()
  g.arc(cx,cy,7,0,tau)
  g.fillStyle='#ffffff'
  g.fill()
  g.lineWidth=2
  g.strokeStyle='#101010'
  g.stroke()
  g.beginPath()
  g.arc(cx,cy,11,0,tau)
  g.strokeStyle='#ffffff'
  g.stroke()
  if(family==='shell'){
    const {w,d}=pick
    const mult=Math.round(w*d*10000)/10000
    $('#equation').textContent=w.toFixed(2)+' × '+d.toFixed(2)+' = '+mult
    $('#contact').textContent=mult>1?'Turns separate':mult<1?'Turns overlap':'Turns touch'
    $('#reason').textContent=mult>1?
      'The inner edge lies beyond the previous turn. Lower W or D until their product reaches 1 to close the gap.':
      mult<1?'The newest turn covers part of the previous one. Raise W or D until their product reaches 1 and the two edges just meet.':
      'The inner edge meets the outer edge of the previous turn. Every point on the dashed line satisfies W × D = 1.'
  } else {
    const data=Growth.model(family,pick)
    const display=group.dimensions.map(([k,s])=>s+' '+Bio.format(k,pick[k]))
    $('#equation').textContent=display.join('  ·  ')
    if(family==='plant'){
      $('#contact').textContent=data.tips+' spore capsules'
      $('#reason').textContent='The average tip sits '+data.mean.toFixed(2)+' main stem lengths above the base. Change the angle while holding P steady to compare heights at the same tip count.'
    } else {
      $('#contact').textContent=data.tips+' branch tips'
      $('#reason').textContent='The helix rises '+data.rise.toFixed(2)+' units per turn. Each full branch extends '+(12.5*Math.sin(pick.lean*Math.PI/180)).toFixed(2)+' units outward from the core.'
    }
  }
  let note=group.help
  all('.examples button').forEach((btn,i)=>{
    const [,u,v,copy]=group.examples[i]
    const active=a===u && b===v
    btn.setAttribute('aria-pressed',active)
    if(active)note=copy
  })
  $('.example-text').textContent=note
  cancelAnimationFrame(mapFrame)
  mapFrame=requestAnimationFrame(()=>Bio.thumbnail($('#map-example'),family,pick))
}
function changePoint(a,b){
  const [x,y]=group.xy
  const val=(i,n)=>Bio.fromUnit(group.dimensions[i],fraction(i,n))
  pick=maps[family]={...group.fixed,[x]:val(0,a),[y]:val(1,b)}
  displayPoint()
}
function place(e) {
  const r=field.getBoundingClientRect()
  const mx=e.clientX-r.left, my=e.clientY-r.top
  if(e.type==='pointerdown') {
    const near=dotExamples().find(([,a,b])=>
      Math.hypot(mx-clamp(X(a)*r.width,5,r.width-5),my-clamp(Y(b)*r.height,5,r.height-5))<13)
    if(near)return changePoint(near[1],near[2])
  }
  const p=Bio.at(family,mx/r.width,1-my/r.height)
  changePoint(p[group.xy[0]],p[group.xy[1]])
}
field.onpointerdown=e=>{field.setPointerCapture(e.pointerId);place(e)}
field.onpointermove=e=>{if(field.hasPointerCapture(e.pointerId))place(e)}
field.onkeydown=e=>{
  const key={ArrowUp:[0,1],ArrowDown:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
  if(!key)return
  e.preventDefault()
  const s=e.shiftKey ? 10 : 1
  changePoint(...group.dimensions.map(([k,,,,,step],i)=>pick[k]+key[i]*s*step))
}
new ResizeObserver(makeMap).observe(field)
$('#load-form').onclick=()=>window.inspectForm(family,pick)

function href(page,kind){
  if(page==='research')return '#research'
  return '#'+(page==='explorer'?names[kind]:page+(kind==='shell'?'':'/'+names[kind]))
}
function openResearch(page){
  const el=$('#'+page)
  const [file,open]={
    paired:['paired','openPaired'],atlas:['blind','openAtlas'],research:['census','openCensus'],recovery:['recovery','openRecovery']
  }[page]
  const show=()=>{
    if(el.hidden)return
    window[open]()
    if(page!=='paired'&&page!=='atlas'&&!el.querySelector('.gr-back'))el.insertAdjacentHTML('afterbegin','<a class="gr-back" href="#research/paired">← Growth clusters</a>')
  }
  if(window[open])return show()
  if(el.dataset.loading)return
  el.dataset.loading='true'
  el.textContent='Loading experiment…'
  const script=document.createElement('script')
  script.src='research/'+file+'.js'+(page==='atlas'||page==='paired'?'?v=3':'')
  script.onload=show
  script.onerror=()=>{
    delete el.dataset.loading
    el.innerHTML='Could not load the experiment. <button class="pill">Try again</button>'
    el.querySelector('button').onclick=()=>openResearch(page)
  }
  document.head.append(script)
}
function chooseFamily(kind){
  if(family===kind)return
  if(family)memory[family]={params,source,preset,spun,zoom,mesh,view}
  cancelRender()
  family=kind
  group=Bio.groups[kind]
  document.body.dataset.family=kind
  controls()
  if(memory[kind]){
    ;({params,source,preset,spun,zoom,mesh,view}=memory[kind])
    paintExplorer()
  }else showForm(group.presets[0])
}
window.inspectForm=(kind,p)=>{
  chooseFamily(kind)
  const equivalent=group.presets.find(f=>group.controls.every(([k])=>p[k]===f[k]))
  showForm(equivalent||p)
  maps[kind]=null
  location.hash=href('explorer',kind)
}
function route(){
  const [first,second]=location.hash.slice(1).split('/')
  section=!first?'landscape':['map','landscape','research'].includes(first)?first:'explorer'
  const slug=section==='explorer'?first:second
  const which=!first?'plant':Object.keys(names).find(k=>names[k]===slug)||'shell'
  if(reader.open)reader.close()
  if($('#method')?.open)$('#method').close()
  if(viewer.classList.contains('expanded'))expand(false)
  hideTips()
  cancelAnimationFrame(mapFrame)
  const page=section!=='research'?section:/^\d+$/.test(second)?'research':
    ['plant','shell','bryo','recovery'].includes(second)?'recovery':second==='paired'?'paired':'atlas'
  for(const el of all('main>section'))el.hidden=el.id!==page
  chooseFamily(section==='research'?family||'plant':which)
  all('nav a').forEach(a=>{
    const key=a.dataset.view
    a.href=href(key,family)
    if(key===section)a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  })
  if(section==='map')mapSetup()
  if(section==='landscape')window.initLandscape(family)
  if(section==='research')openResearch(page)
  const slot=$('#'+section+' .family-slot')
  if(slot){
    slot.setAttribute('role','group')
    slot.setAttribute('aria-label','Organism')
    slot.innerHTML=['plant','bryo','shell'].map(k=>[k,Bio.groups[k]]).map(([kind,config])=>
      '<a href="'+href(section,kind)+'" '+(family===kind?'aria-current="true"':'')+'><svg aria-hidden="true"><use href="#s-'+kind+'"/></svg>'+config.label+'</a>'
    ).join('')
  }
  window.scrollTo(0,0)
}
window.addEventListener('hashchange',route)
route()
