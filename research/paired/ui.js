const $=s=>document.getElementById('pg-'+s)
const section=document.getElementById('paired')
const {grow,program,mechanisms}=lib_grammar
const {viewer,thumbnail}=lib_surface
const {count,groups,traits,complete}=meta
const stride=traits.length+2
const number=n=>n.toLocaleString('en-US')
const pad=i=>String(i+1).padStart(2,'0')
const cl=c=>c===255?'Capped':'Cluster '+pad(c)
const byId=id=>rows[(id-1)*stride+1]
const mask=id=>(id-1)%16
const label=m=>m===0?'No mechanisms':m===15?'All four':mechanisms.filter((_,i)=>m>>i&1).join(' + ')
const trace=id=>grow(program(id))
const displayed=(el,b)=>el.hidden=!b
const pressed=(el,b)=>el.setAttribute('aria-pressed',String(b))
const buttons=(el,fn)=>Array.from(el.querySelectorAll('button')).forEach(fn)
const option=(value,name)=>'<option value="'+value+'">'+name+'</option>'
const groupIds=groups.map(()=>[])
let rows,screening,scores,loading,chart,scene,frame=0,chosen,selected,mode='groups',target=null
let page=0,pool=[],members=[],lastGroup=-1,previous,comparisonToken=0,variantStart
const value=id=>scores[2*(id-1)+(target==='human'?1:0)]
const pct=s=>(s*100).toFixed(1)+'%'
const score=id=>((value(id)&32767)/32767).toFixed(3)
const passes=id=>!!(value(id)&32768)
const test=t=>screening.audit(t)[target]
function tiles(container,items,compare=false,sharedBasis=null){
  container.replaceChildren()
  for(const {id,top,bottom,description} of items){
    const b=document.createElement('button')
    b.dataset.run=id
    b.setAttribute('aria-label',description)
    b.innerHTML='<canvas aria-hidden="true"></canvas><span>'+top+'</span><small>'+bottom+'</small>'
    b.onclick=()=>{
      if(container===$('samples'))jump(id)
      else show(id)
      if(matchMedia('(max-width:900px)').matches)$('find').scrollIntoView({block:'start'})
    }
    container.append(b)
    const t=trace(id)
    thumbnail(b.firstChild,t,sharedBasis||(compare?test(t).basis:null))
  }
}
function variants(){
  variantStart=chosen-mask(chosen)
  const basis=target&&!selected.capped?test(selected).basis:lib_surface.autoFrame(selected.nodes)
  tiles($('board'),Array.from({length:16},(_,m)=>{
    const id=variantStart+m
    const dots=mechanisms.map((_,i)=>m>>i&1?'●':'○').join(' ')
    const bottom=byId(id)===255?'Capped':target?(passes(id)?'✓ ':'')+score(id):'#'+id
    return {id,top:dots,bottom,description:'Run '+id+', '+label(m)+(target?', '+bottom:'')}
  }),false,basis)
  buttons($('board'),(b,i)=>b.title=label(i))
  $('context').textContent='Same angle for all 16. Filled dots mark reflection, repetition, regions and expansion, in that order.'
}
function gallery(){
  tiles($('board'),groups.map(g=>({
    id:g.medoid,top:pad(g.index),bottom:number(g.size),
    description:cl(g.index)+', '+number(g.size)+' runs, representative '+g.medoid
  })))
  $('context').textContent='Choose a cluster to inspect its representative and sample its members.'
}
function mark(){
  buttons($('board'),b=>pressed(b,mode==='groups'?byId(+b.dataset.run)===byId(chosen):chosen===+b.dataset.run))
  buttons($('samples'),b=>pressed(b,+b.dataset.run===chosen))
}
function sampleMore(){
  const c=byId(chosen),ids=groupIds[c]
  lastGroup=c
  if(!ids){
    members=[]
    $('samples').replaceChildren()
    $('more').textContent='Site limit reached'
    displayed($('center'),false)
    displayed($('mix'),false)
    return
  }
  displayed($('center'),true)
  displayed($('mix'),true)
  $('more').textContent=cl(c)+' · '+number(ids.length)+' runs'
  const unique=new Set()
  while(unique.size<8){
    const id=ids[Math.floor(Math.random()*ids.length)]
    if(id!==chosen&&id!==groups[c].medoid)unique.add(id)
  }
  members=[...unique]
  tiles($('samples'),members.map(id=>({id,top:'',bottom:'#'+id,description:'Inspect run '+id})))
  mark()
}
function resetFilter(){
  $('filter').value='-1'
  $('combo').value='-1'
}
function poolForView(){
  const c=+$('filter').value,m=+$('combo').value
  pool=c<0?groupIds.flat():groupIds[c].slice()
  if(m>=0)pool=pool.filter(id=>mask(id)===m)
  if(mode==='rank')pool.sort((a,b)=>value(b)-value(a)||a-b)
}
function ranking(){
  const i=page*12
  tiles($('board'),pool.slice(i,i+12).map((id,j)=>({
    id,top:passes(id)?'Pass':String(i+j+1).padStart(2,'0'),bottom:score(id),
    description:'Rank '+(i+j+1)+', run '+id+', '+score(id)+(passes(id)?', passes':', below threshold')
  })),true)
  $('context').textContent=pool.length?(i+1)+'–'+number(Math.min(i+12,pool.length))+' of '+number(pool.length)+' · passes first':'No completed runs in this selection.'
  $('before').disabled=!page
  $('after').disabled=i+12>=pool.length
  mark()
}
function map(){
  const a=+$('x').value,b=+$('y').value
  const points=pool.map(id=>{
    const k=(id-1)*stride+2
    return {id,v:[rows[k+a]/255,rows[k+b]/255]}
  })
  chart.set({points,x:0,y:1,labels:[traits[a],traits[b]],selected:chosen})
  $('context').textContent=number(pool.length)+' runs · select a point, scroll to zoom, drag to pan'
}
function switchView(name,jump=false){
  mode=name
  buttons($('tabs'),b=>pressed(b,b.dataset.tab===name))
  displayed($('legend'),!target&&name==='groups')
  displayed($('projection'),name==='map')
  displayed($('board'),name!=='map')
  displayed($('paging'),name==='rank')
  displayed($('filters'),name==='map'||name==='rank')
  $('board').classList.toggle('pg-ranked',name==='rank')
  if(name==='variants'){
    resetFilter()
    variants()
  }else if(name==='groups'){
    resetFilter()
    gallery()
  }else{
    poolForView()
    if(name==='rank'){
      page=jump?0:Math.max(0,Math.floor(pool.indexOf(chosen)/12))
      ranking()
    }else{
      chart.reset()
      map()
    }
    if(jump&&pool.length)show(pool[0])
  }
  mark()
}
function stop(){
  cancelAnimationFrame(frame)
  frame=0
  $('play').textContent='▶'
  $('play').setAttribute('aria-label','Play growth')
}
function progress(t){
  $('time').value=Math.round(t*100)
  $('value').value=$('time').value+'%'
  scene.progress(t)
}
function play(){
  if(frame){stop();return}
  const at=+$('time').value
  const start=performance.now()-(at===100?0:at*45)
  const tick=now=>{
    const t=Math.min(1,(now-start)/4500)
    progress(t)
    if(t<1)frame=requestAnimationFrame(tick)
    else stop()
  }
  $('play').textContent='Ⅱ'
  $('play').setAttribute('aria-label','Pause growth')
  frame=requestAnimationFrame(tick)
}
function report(t){
  const el=$('report')
  displayed(el,!!target)
  if(!target)return null
  if(t.capped){
    el.textContent='Growth stopped at the site limit. This run was excluded from both tests.'
    return null
  }
  const result=test(t)
  const head='<div class="pg-spread"><strong>'+(target==='human'?'Human':'Crab')+'-like · '+result.score.toFixed(3)+'</strong><span>'+(result.pass?'Passes all criteria':'Below threshold')+'</span></div>'
  const detail=screening.criteria[target].map((name,j)=>{
    const a=result.parts[j],b=screening.thresholds[target][j]
    return '<div class="pg-test"><span>'+name+'</span><span class="pg-track"><i style="width:'+pct(a)+'"></i><b style="left:'+pct(b)+'"></b></span><span>'+(a>=b?'✓':'×')+' '+a.toFixed(3)+' / '+b.toFixed(2)+'</span></div>'
  })
  const note=target==='crab'?'Forks can supply multiple paired tips. Count separate attachments in Skeleton.':'Check the side view and the spacing between the two branch pairs.'
  el.innerHTML=head+detail.join('')+'<p>Score / minimum · mean required '+screening.cutoff.toFixed(2)+'. '+note+'</p>'
  return result.basis
}
function details(){
  const p=program(chosen),c=byId(chosen)
  $('spec').textContent='Draw '+number(p.draw)+' · '+p.rules.length+' growth rules · '+label(p.mask)
  $('measures').innerHTML=traits.map((name,i)=>{
    const a=rows[(chosen-1)*stride+2+i]/255
    return '<div class="pg-spread"><span>'+name+'</span><span>'+a.toFixed(3)+(c===255?'':' / '+groups[c].center[i].toFixed(3))+'</span></div>'
  }).join('')
  $('code').textContent=(c===255?'Partial measurements':'Run / cluster mean')+'\n\n'+JSON.stringify(p,null,2)
}
function show(id,update=true){
  if(!Number.isInteger(id)||id<1||id>count)return
  stop()
  chosen=id
  selected=trace(id)
  const c=byId(id)
  $('id').value=id
  $('caption').textContent=cl(c)+'   ·   '+selected.nodes.length+' sites   ·   '+selected.links.length+' joins'
  scene.set(selected,report(selected))
  progress(1)
  $('draw').textContent='Draw '+number(program(id).draw)+' · switch mechanisms'
  if(mode==='variants'&&id-mask(id)!==variantStart)variants()
  buttons($('flags'),(b,i)=>pressed(b,!!(mask(id)&(1<<i))))
  if(c!==lastGroup||!members.length&&c!==255)sampleMore()
  if(mode==='map')chart.select(id)
  mark()
  details()
  if(update){
    const hash='#research/paired/'+id+(target?'/'+target:'')
    if(location.hash!==hash)history.replaceState(null,'',hash)
  }
}
function jump(id){
  if((mode==='rank'||mode==='map')&&!pool.includes(id)){
    resetFilter()
    if(byId(id)===255)switchView('groups')
    else switchView(mode)
  }
  if(mode==='rank'){
    const i=pool.indexOf(id)
    if(i>=0&&Math.floor(i/12)!==page){
      page=Math.floor(i/12)
      ranking()
    }
  }
  show(id)
}
function save(){
  const data={seal:meta.seal,program:program(chosen),cluster:byId(chosen)===255?null:byId(chosen)+1,
    traits:Object.fromEntries(traits.map((s,i)=>[s,rows[(chosen-1)*stride+2+i]/255])),
    trace:selected}
  if(target&&!selected.capped)data.test={target,...test(selected),criteria:screening.criteria[target],minima:screening.thresholds[target],cutoff:screening.cutoff}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  a.download='growth-'+chosen+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
async function decompress(bytes){
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
async function loadScores(){
  if(screening&&scores)return
  if(!window.pairedScreens)await new Promise((resolve,reject)=>{
    const s=document.createElement('script')
    s.onload=resolve
    s.onerror=()=>reject(Error('Comparison download failed'))
    s.src='research/paired-tests.js'
    document.head.append(s)
  })
  screening=window.pairedScreens
  if(screening.meta.blind!==meta.seal)throw Error('Archive version mismatch')
  const binary=Uint8Array.from(atob(screening.packed),c=>c.charCodeAt(0))
  scores=new Uint16Array((await decompress(binary)).buffer)
  if(scores.length!==2*count)throw Error('Incomplete comparison file')
}
function setTarget(key,id){
  target=key
  const active=!!key
  for(const name of ['revealed','type','audit-info'])displayed($(name),active)
  displayed($('tabs').querySelector('[data-tab="rank"]'),active)
  $('reveal').setAttribute('aria-expanded',String(active))
  $('reveal').lastElementChild.textContent=active?'Hide shape tests':'Reveal shape tests'
  buttons($('type'),b=>pressed(b,b.dataset.target===key))
  resetFilter()
  if(active){
    const result=screening.meta.results[key]
    $('totals').textContent=number(result.passes)+' of '+number(complete)+' completed runs passed all six criteria and the mean threshold.'
    $('notes').innerHTML='<p>I froze the growth programs, measurements and clusters before running either test. Each test uses the principal plane of the sites and keeps the best of four orientations. The viewer opens at that angle. Rotate the surface and check the skeleton to see how much of the resemblance depends on the projection.</p>'+
      '<p>The crab test looks for a broad, shallow form with bilateral branches, distinct attachment points, a thick center and a differentiated front pair. It does not test for a folded abdomen. The human test looks for an upright arrangement with a central thickening above a neck, a continuous middle, two upper side branches and two lower ones. Joined tips are excluded.</p>'+
      '<p>Each of the six scores must reach its individual minimum and the mean must reach 0.80. The ranking gives priority to passes, then sorts by mean score. A score measures agreement with these geometric criteria. It gives no probability of anatomy, biological function or evolutionary convergence. A small change to a threshold can change the number of passes.</p>'
    switchView('rank',true)
    if(id)jump(id)
  }else{
    switchView('groups')
    show(id||previous||groups[0].medoid)
  }
}
async function reveal(key='crab',id){
  const ticket=++comparisonToken
  if(!target)previous=chosen
  $('reveal').disabled=true
  $('error').hidden=true
  try{
    await loadScores()
    if(ticket===comparisonToken&&!section.hidden)setTarget(key,id)
  }catch(e){
    $('error').textContent='Could not open the comparisons. Try Reveal again.'
    $('error').hidden=false
    console.error(e)
  }finally{$('reveal').disabled=false}
}
function setup(){
  section.innerHTML=template
  for(let i=1;i<=count;i++)groupIds[byId(i)]?.push(i)
  scene=viewer($('form'))
  chart=createPlot($('map'),id=>show(id))
  $('summary').textContent=number(meta.count)+' runs · '+number(meta.draws)+' base programs · '+groups.length+' clusters'
  $('method').textContent='I stopped each run at '+meta.cap+' sites. '+number(complete)+' runs finished and '+number(count-complete)+' reached the limit before finishing. I grouped the completed runs with k-means on 16 equally weighted measurements. I chose 16 clusters for browsing. They explain '+pct(meta.diagnostics.explained)+' of the variation in the measurements, with an average silhouette of '+meta.diagnostics.silhouetteSq.toFixed(3)+' using squared distances. The groups overlap.'
  $('seal').textContent='Blind archive '+meta.seal.slice(0,20)+' · '+number(meta.sites)+' sites.'
  $('flags').innerHTML=mechanisms.map(name=>'<button><i></i>'+name+'</button>').join('')
  buttons($('flags'),(b,i)=>b.onclick=()=>jump(((chosen-1)^(1<<i))+1))
  buttons($('render'),b=>b.onclick=()=>{
    buttons($('render'),a=>pressed(a,b===a))
    scene.mode(b.dataset.render)
  })
  buttons($('tabs'),b=>b.onclick=()=>switchView(b.dataset.tab,b.dataset.tab==='rank'))
  buttons($('type'),b=>b.onclick=()=>setTarget(b.dataset.target))
  $('filter').innerHTML=option(-1,'All clusters')+groups.map(g=>option(g.index,cl(g.index))).join('')
  $('combo').innerHTML=option(-1,'All combinations')+Array.from({length:16},(_,m)=>option(m,label(m))).join('')
  $('combo').onchange=$('filter').onchange=()=>switchView(mode,true)
  for(const key of ['x','y']){
    const axis=$(key),other=$(key==='x'?'y':'x')
    axis.innerHTML=traits.map((t,i)=>option(i,t)).join('')
    axis.value=key==='x'?0:3
    axis.onchange=()=>{
      if(other.value===axis.value)other.value=(+axis.value+1)%traits.length
      chart.reset()
      map()
    }
  }
  $('home').onclick=chart.reset
  $('before').onclick=()=>{page--;ranking();show(pool[page*12])}
  $('after').onclick=()=>{page++;ranking();show(pool[page*12])}
  $('mix').onclick=sampleMore
  $('center').onclick=()=>jump(groups[byId(chosen)].medoid)
  $('reset').onclick=scene.reset
  $('time').oninput=()=>{stop();progress(+$('time').value/100)}
  $('play').onclick=play
  $('shuffle').onclick=()=>{
    const choices=mode==='groups'||mode==='variants'?groupIds[byId(chosen)]:pool
    if(choices?.length)jump(choices[Math.floor(Math.random()*choices.length)])
    else jump(groups[Math.floor(Math.random()*groups.length)].medoid)
  }
  $('find').onsubmit=e=>{e.preventDefault();jump(+$('id').value)}
  $('reveal').onclick=()=>target?setTarget(null):reveal()
  $('json').onclick=save
  window.addEventListener('hashchange',()=>{if(section.hidden){stop();comparisonToken++}})
}
async function boot(){
  const offline=document.getElementById('pg-binary')
  const bytes=offline?Uint8Array.from(atob(offline.textContent),c=>c.charCodeAt(0)):
    new Uint8Array(await (await fetch('research/paired.bin')).arrayBuffer())
  rows=await decompress(bytes)
  if(rows.length!==count*stride)throw Error('Incomplete measurements')
  setup()
}
window.openPaired=async function(){
  if(!loading){
    section.textContent='Loading growth clusters…'
    loading=boot()
  }
  try{await loading}catch(e){
    loading=null
    section.innerHTML='Could not load the archive. <button class="pill">Try again</button>'
    section.querySelector('button').onclick=window.openPaired
    console.error(e)
    return
  }
  if(section.hidden)return
  comparisonToken++
  const [,,raw,key]=location.hash.split('/')
  const id=Number.isInteger(+raw)&&+raw>0&&+raw<=count?+raw:groups[0].medoid
  target=null
  previous=id
  lastGroup=-1
  setTarget(null,id)
  if(['human','crab'].includes(key))await reveal(key,id)
}
