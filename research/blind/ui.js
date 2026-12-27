const {grow}=grammar
const {geometry}=render
const {labels,decode,distance}=measure
const panel=document.getElementById('atlas')
const el=id=>document.getElementById('ab-'+id)
const number=x=>x.toLocaleString('en-US')
const fixed=x=>Number(x.toFixed(3)).toString()
const state=i=>String.fromCharCode(65+i)
const from64=data=>new Uint16Array(Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer)
const embedded=from64(packed)
const deep=ids.map((id,i)=>decode(embedded,i,id))
const byId=new Map(deep.map(p=>[p.id,p]))
const controls=new Set(ids.slice(meta.diverse))
const startId=145105
let entire,loading,revealing,stage='extended',points=deep,selected,refs=[],active=null
let chart,model,target,trace,page=0,clock=0,sweep=false,request=0,painting=0
let gallery=[],ranked=[],rankedBy,rankedFrom,beforeReveal
const screens=new Map()
function screenData(){
  if(!loading)loading=(async()=>{
    const binary=document.getElementById('ab-binary')
    let data
    if(binary)data=from64(binary.textContent)
    else{
      const fetched=await fetch('research/blind.bin')
      if(!fetched.ok)throw Error('Load failed')
      const stream=fetched.body.pipeThrough(new DecompressionStream('gzip'))
      data=new Uint16Array(await new Response(stream).arrayBuffer())
    }
    if(data.length!==meta.screen.count*measure.fields)throw Error('Incomplete screen file')
    entire=Array.from({length:meta.screen.count},(_,i)=>decode(data,i))
    return entire
  })().catch(err=>{loading=null;throw err})
  return loading
}
function loadRefs(){
  if(!revealing)revealing=new Promise((resolve,reject)=>{
    const inline=document.getElementById('ab-offline')
    const s=document.createElement('script')
    s.onload=resolve
    s.onerror=reject
    if(inline)s.textContent=inline.textContent
    else s.src='research/compare.js'
    document.head.append(s)
    if(inline)resolve()
  }).catch(e=>{revealing=null;throw e})
  return revealing
}
function status(message=''){
  el('status').hidden=!message
  el('status').textContent=message
}
function program(id){return sample.sample(id)}
function develop(id){return grow(program(id),1,meta[stage].cap)}
function point(id){return stage==='screen'?entire?.[id-1]:byId.get(id)}
function filter(p){
  if(!p||el('complete').checked&&p.capped)return false
  switch(el('filter').value){
    case 'chain':return !p.forks
    case 'branched':return p.forks>0
    case 'linked':return p.links>0
    case 'single':return p.id<=12288
    case 'double':return p.id>12288
    case 'diverse':return byId.has(p.id)&&!controls.has(p.id)
    case 'control':return controls.has(p.id)
    default:return true
  }
}
function syncMap(){
  chart.set({points,x:+el('x').value,y:+el('y').value,labels,refs,active:active?.id,selected:selected.id})
  el('count').textContent=number(points.length)+' programs'
}
function stop(){
  cancelAnimationFrame(clock)
  clock=0
  el('play').innerHTML='<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8Z"/></svg>'
  el('play').setAttribute('aria-label','Play growth')
}
function seek(t){
  const range=el('time')
  range.value=100*t
  range.style.setProperty('--at',range.value+'%')
  range.nextElementSibling.textContent=Math.round(range.value)+'%'
  model.progress(t)
  if(active)target.progress(t)
}
function play(){
  if(clock)return stop()
  const q=+el('time').value/100
  const t0=performance.now()-(q>=1?0:q)*6000
  el('play').innerHTML='<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>'
  el('play').setAttribute('aria-label','Pause growth')
  let last=0
  function tick(now){
    const t=Math.min(1,Math.max(0,(now-t0)/6000))
    if(now-last>45||t===1){seek(t);last=now}
    if(t<1)clock=requestAnimationFrame(tick)
    else stop()
  }
  clock=requestAnimationFrame(tick)
}
function surface(t,useSections=false){
  // Rescale the playback clock for truncated runs so the final captured step
  // always coincides with the end of the slider.
  const mesh=geometry(t,useSections)
  let last=0
  for(const a of t.nodes)last=Math.max(last,a.t)
  if(last&&last<1){
    for(const e of mesh.edges)e[4]/=last
    for(const r of mesh.rings)r[3]/=last
  }
  return mesh
}
function nearest(list,pivot,amount,exclude=0){
  const out=[]
  let bound=Infinity
  for(const p of list){
    if(p.id===exclude)continue
    const d=distance(p.v,pivot.v)
    if(d>=bound)continue
    let i=out.length
    while(i&&d<out[i-1].d)i--
    out.splice(i,0,{p,d})
    if(out.length>amount)out.pop()
    if(out.length===amount)bound=out[amount-1].d
  }
  return out
}
function rank(){
  const pivot=active||selected
  if(rankedBy!==pivot||rankedFrom!==points){
    rankedBy=pivot
    rankedFrom=points
    page=0
    ranked=nearest(points,pivot,60,active?0:selected.id)
  }
}
function drawGallery(){
  cancelAnimationFrame(painting)
  rank()
  const slice=ranked.slice(6*page,6*page+6)
  el('neighbors').textContent=active?'Closest to '+active.label:'Nearby forms'
  el('next').disabled=ranked.length<=6
  el('next').textContent=(page+1)*6>=ranked.length?'First six ↺':'Next six →'
  el('note').textContent=active?'Ordered by distance from the reference across all ten traits.':'Ordered by distance from program #'+selected.id+' across all ten traits.'
  gallery.forEach(({button},i)=>{
    const item=slice[i]
    button.hidden=!item
    if(!item)return
    const key=stage+'/'+item.p.id
    if(button.dataset.shown!==key)button.firstChild.style.visibility='hidden'
    button.dataset.id=item.p.id
    button.setAttribute('aria-pressed',item.p.id===selected.id)
    button.lastElementChild.innerHTML='#'+item.p.id+'<small>'+item.d.toFixed(3)+'</small>'
  })
  let i=0
  function paint(){
    if(i>=slice.length||panel.hidden)return
    const {p}=slice[i]
    const tile=gallery[i],key=stage+'/'+p.id
    if(tile.button.dataset.shown!==key){
      tile.view.set(surface(develop(p.id)))
      requestAnimationFrame(()=>{
        if(stage+'/'+tile.button.dataset.id!==key)return
        tile.button.dataset.shown=key
        tile.button.firstChild.style.visibility='visible'
      })
    }
    i++
    if(i<slice.length)painting=requestAnimationFrame(paint)
  }
  painting=requestAnimationFrame(paint)
}
function readout(){
  const p=selected
  const prefix=active?'<th>Reference</th>':''
  el('table').tHead.innerHTML='<tr><th>Trait</th><th>#'+p.id+'</th>'+prefix+'</tr>'
  el('table').tBodies[0].innerHTML=labels.map((label,i)=>
    '<tr><th>'+label+'</th><td><i style="width:'+p.v[i]*100+'%"></i>'+p.v[i].toFixed(3)+'</td>'+
    (active?'<td><i style="width:'+active.v[i]*100+'%"></i>'+active.v[i].toFixed(3)+'</td>':'')+'</tr>').join('')+
    ['n','forks','links'].map((key,i)=>'<tr><th>'+['Sites','Forks','Crossbars'][i]+'</th><td>'+number(p[key])+'</td>'+
      (active?'<td>'+number(active[key])+'</td>':'')+'</tr>').join('')
  const {rules}=program(p.id)
  const source=controls.has(p.id)?'Random control':byId.has(p.id)?'Diversity selection':'Screen only'
  el('route').textContent='Structure '+(1+((p.id-1)>>>12))+' of 73 · '+source
  const lines=[]
  rules.forEach((rule,s)=>{
    const gate=rule.test
    for(const [count,ops] of Object.entries(rule.cases)){
      const when=gate?gate.key+(((+count===2)===gate.more)?' > ':' ≤ ')+fixed(gate.cut):''
      const actions=ops.map(op=>{
        const angle=motion.angle(op.Q)*180/Math.PI
        const delta='advance '+fixed(motion.norm(op.d))+(op.q!==1?' × '+fixed(op.q)+'<sup>age</sup>':'')
        return state(op.to)+' · '+delta+', rotate '+fixed(angle)+'°, radius × '+fixed(op.scale)+
          (op.offset?', shift '+fixed(op.offset):'')
      })
      lines.push('<div class="ab-rule"><code>'+state(s)+' → '+ops.map(o=>state(o.to)).join(' ')+'</code> '+when+
        '<p>'+actions.join('<br>')+'</p></div>')
    }
    if(rule.join)lines.push('<p>Link adjacent '+state(s)+' sites every '+rule.join.period+' layers from age '+rule.join.phase+'.</p>')
  })
  el('rules').innerHTML=lines.join('')
}
function show(id,save=true){
  const chosen=point(id)
  if(!filter(chosen))return
  selected=chosen
  stop()
  trace=develop(id)
  el('id').value=id
  el('counts').textContent=number(trace.nodes.length)+' sites · '+number(chosen.forks)+' forks'
  el('cap').textContent=chosen.capped?'Capped at '+number(meta[stage].cap):'Complete'
  el('sweep').hidden=!!chosen.forks
  sweep=false
  el('sweep').textContent='Sections'
  el('ref-panel').hidden=!active
  el('model-name').textContent=active?'#'+id:''
  if(active){
    el('target-name').textContent=active.label+(active.capped?' · capped':'')
    el('distance').textContent='Distance '+distance(chosen.v,active.v).toFixed(4)
    target.set(surface(active.trace))
  }
  model.set(surface(trace))
  seek(1)
  syncMap()
  drawGallery()
  readout()
  if(save){
    const hash='#research/atlas/'+id+'/'+stage
    if(location.hash!==hash)history.replaceState(null,'',hash)
  }
}
function pickReference(id){
  active=refs.find(r=>r.id===id)||refs[0]
  el('ref').value=active.id
  rank()
  page=0
  chart.reset()
  show(ranked[0].p.id)
}
function setReferences(on,id,save=true){
  el('reveal').setAttribute('aria-expanded',on)
  el('reveal').lastElementChild.textContent=on?'Hide McGhee’s examples':'Reveal McGhee’s examples'
  el('comparison').hidden=!on
  if(on){
    if(!screens.has(stage))screens.set(stage,window.atlasReferences(meta[stage].cap))
    refs=screens.get(stage)
    el('ref').innerHTML=refs.map(r=>'<option value="'+r.id+'">'+r.group+' · '+r.label+'</option>').join('')
    pickReference(id)
  }else{
    refs=[]
    active=null
    el('ref').innerHTML=''
    const prior=filter(point(beforeReveal))?beforeReveal:selected.id
    show(id||prior,save)
    beforeReveal=null
  }
}
function subset(id,save=true){
  const pool=stage==='screen'?entire:deep
  points=pool.filter(filter)
  status()
  if(!points.length){
    el('complete').checked=false
    el('filter').value='any'
    points=pool
    status('No programs meet both filters. All forms are visible again.')
  }
  chart.reset()
  if(active)setReferences(true,active.id)
  else show(filter(point(id))?id:points[0].id,save)
}
async function changeStage(value,id,save=true){
  const token=++request
  if(value==='screen'&&!entire){
    status('Loading all 299,008 programs…')
    try{await screenData()}catch{
      if(token===request)status('Could not open the full screen. Select All to try again.')
      return
    }
  }
  if(token!==request||panel.hidden)return
  stage=value
  for(const b of el('stage').querySelectorAll('[data-stage]'))b.setAttribute('aria-pressed',b.dataset.stage===stage)
  subset(id,save)
}
function download(){
  const id=selected.id
  const text=JSON.stringify({id,stage,cap:meta[stage].cap,seal:meta.seal,program:program(id),
    measurements:Object.fromEntries(labels.map((label,i)=>[label,selected.v[i]]))},null,2)
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}))
  a.download='blind-'+id+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function setup(){
  panel.innerHTML=template
  chart=createPlot(el('chart'),id=>show(id),pickReference)
  model=window.growthView(el('model'))
  target=window.growthView(el('target'))
  for(let i=0;i<6;i++){
    const button=document.createElement('button')
    button.innerHTML='<canvas data-budget="1500000" tabindex="-1" inert aria-hidden="true"></canvas><span></span>'
    button.onclick=()=>show(+button.dataset.id)
    el('gallery').append(button)
    gallery.push({button,view:window.growthView(button.firstChild)})
  }
  for(const key of ['x','y']){
    const axis=el(key)
    axis.innerHTML=labels.map((label,i)=>'<option value="'+i+'">'+label+'</option>').join('')
    axis.value=key==='x'?0:3
    axis.onchange=()=>{
      const other=el(key==='x'?'y':'x')
      if(axis.value===other.value)other.value=(+axis.value+1)%labels.length
      syncMap()
    }
  }
  for(const b of el('stage').querySelectorAll('[data-stage]'))b.onclick=()=>changeStage(b.dataset.stage,selected.id)
  el('filter').onchange=el('complete').onchange=()=>subset(selected.id)
  el('reveal').onclick=async()=>{
    const on=!active
    if(on){
      beforeReveal=selected.id
      el('reveal').disabled=true
      try{await loadRefs()}catch{status('Could not load the reference models. Try Reveal again.');return}
      finally{el('reveal').disabled=false}
    }
    if(panel.hidden)return
    status()
    setReferences(on)
  }
  el('ref').onchange=e=>pickReference(e.target.value)
  el('nearest').onclick=()=>pickReference(active.id)
  el('time').oninput=e=>{stop();seek(e.target.value/100)}
  el('play').onclick=play
  el('reset-map').onclick=()=>chart.reset()
  el('home').onclick=()=>{model.reset();target.reset()}
  el('next').onclick=()=>{page=(page+1)*6>=ranked.length?0:page+1;drawGallery()}
  el('random').onclick=()=>show(points[Math.floor(Math.random()*points.length)].id)
  el('sweep').onclick=()=>{
    sweep=!sweep
    model.set(surface(trace,sweep),null,'model',true)
    el('sweep').textContent=sweep?'Tubes':'Sections'
    seek(el('time').value/100)
  }
  el('save').onclick=download
  el('id').oninput=e=>e.target.setCustomValidity('')
  el('find').onsubmit=e=>{
    e.preventDefault()
    const input=el('id'),id=Number(input.value)
    if(!Number.isInteger(id)||id<1||id>meta.screen.count){
      input.setCustomValidity('Choose a program from 1 to 299008.')
      input.reportValidity()
      return
    }
    if(filter(point(id)))show(id)
    else{
      el('filter').value='any'
      el('complete').checked=false
      active=null
      refs=[]
      el('comparison').hidden=true
      el('reveal').setAttribute('aria-expanded','false')
      el('reveal').lastElementChild.textContent='Reveal McGhee’s examples'
      changeStage(point(id)?stage:'screen',id)
    }
  }
  el('audit').textContent=number(meta.screen.sites)+' sites were recorded in the screen, with '+number(meta.screen.capped)+
    ' capped runs. The selection covered '+number(meta.cells)+' occupied cells before thinning. '+
    number(meta.extended.count-meta.extended.capped)+' extended runs reached the horizon and '+number(meta.extended.capped)+
    ' were capped. Archive fingerprint '+meta.seal.slice(0,16)+'.'
  window.addEventListener('hashchange',()=>{
    if(panel.hidden){stop();request++;cancelAnimationFrame(painting)}
  })
}
window.openAtlas=function(){
  if(!chart)setup()
  const [,,raw,mode]=location.hash.split('/')
  const id=Number.isInteger(+raw)&&+raw>0&&+raw<=meta.screen.count?+raw:startId
  el('filter').value='any'
  el('complete').checked=false
  if(active)setReferences(false,null,false)
  if(!selected)show(startId,false)
  changeStage(raw==='all'||mode==='screen'||!byId.has(id)?'screen':'extended',id,false)
}
