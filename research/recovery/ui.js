const {examples,observe}=benchmarks
const {grow}=grammar
const {geometry}=render
const {solve,crop}=fit
const {score}=evaluate
const {I,motion,turn,angle,norm,dot}=vectors
const panel=document.getElementById('recovery')
const el=id=>panel.querySelector('#gr-'+id)
const number=x=>x.toLocaleString('en-US')
const rounded=(x,n=3)=>Number(x.toFixed(n))
const degrees=a=>rounded(a*180/Math.PI,2)+'°'
const state=s=>String.fromCharCode(65+s)
const cuts=[40,50,64,76]
const pct=f=>f===1?'100%':f>.999?'&gt;99.9%':f&&f<.001?'&lt;0.1%':rounded(f*100,1)+'%'
const levels=['gain','step','span']
const samples=new Map()
let camera,thumb,ref,reference,observed,learned,current,group,variant,seed,cut
let mode='model',play=0,request=0,editFrame=0
const draws={plant:'Plants',shell:'Shells',bryo:'Bryozoans'}
const playIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8Z"/></svg>'
const pauseIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>'

function stop(){
  cancelAnimationFrame(play)
  play=0
  el('play').innerHTML=playIcon
  el('play').setAttribute('aria-label','Play growth')
}
function fill(input){
  input.style.setProperty('--level',(input.value-input.min)/(input.max-input.min)*100+'%')
}
function seek(t){
  const input=el('time')
  input.value=t*100
  fill(input)
  el('now').textContent=Math.round(input.value)+'%'
  el('phase').textContent=t<=cut+1e-8?'Observed':'Unseen'
  camera.progress(t)
}
function togglePlayback(){
  if(play)return stop()
  const from=Number(el('time').value)/100
  const at=performance.now()-(from>=1?0:from)*7800
  el('play').innerHTML=pauseIcon
  el('play').setAttribute('aria-label','Pause growth')
  function tick(now){
    const t=Math.max(0,Math.min(1,(now-at)/7800))
    seek(t)
    if(t<1)play=requestAnimationFrame(tick)
    else stop()
  }
  play=requestAnimationFrame(tick)
}
function setMode(name){
  mode=name
  for(const button of el('modes').children)button.setAttribute('aria-pressed',button.dataset.mode===name)
  el('legend').textContent=mode==='overlay'?'Solid model · Outlined reference':'Drag to rotate · Click and scroll to zoom'
  camera.mode(mode)
}

// Transform only fitted operations. Subsequent sites are always regrown.
function adjust(program){
  const gain=el('gain').value/100,step=el('step').value/100,span=el('span').value/100
  const copy=JSON.parse(JSON.stringify(program))
  for(const rule of copy.rules){
    if(rule.test?.key==='span')rule.test.cut*=span
    for(const ops of Object.values(rule.cases))for(const op of ops){
      if(gain!==1){
        const zero=[0,0,0]
        const m=motion({F:I,p:zero},{F:op.Q,p:zero})
        if(m.theta)op.Q=turn(m.axis,m.theta*gain)
      }
      op.d=op.d.map(x=>x*step)
    }
  }
  return copy
}
function rulesText(predicted){
  const lines=[]
  const line=(label,test,txt)=>lines.push('<div class="gr-line"><code>'+label+'<small>'+test+'</small></code><span>'+txt+'</span></div>')
  current.rules.forEach((r,s)=>{
    const g=r.test
    for(const [n,ops] of Object.entries(r.cases)){
      const op=ops[0],label=state(s)+' → '+ops.map(x=>state(x.to)).join(' ')
      let cond='Every step'
      if(g){
        const more=(n==='2')===g.more
        cond=g.key==='age'?(more?'Age ≥ '+Math.ceil(g.cut):'Age ≤ '+Math.floor(g.cut)):
          'If '+g.key+(more?' &gt; ':' ≤ ')+rounded(g.cut)
      }
      const pieces=[]
      if(ops.length===2&&ops[0].to===ops[1].to){
        if(op.offset)pieces.push('Separate by '+rounded(Math.abs(op.offset-ops[1].offset))+' of the local interval')
        else {
          const v=ops[1].d,cos=dot(op.d,v)/(norm(op.d)*norm(v))
          pieces.push('Fork at '+degrees(Math.acos(Math.min(1,Math.max(-1,cos)))))
        }
      }
      for(const [j,u] of ops.entries()){
        if(j&&u.to===op.to)continue
        const theta=angle(u.Q)
        let text='Advance '+rounded(norm(u.d),5)
        if(u.q!==1)text+=' × '+rounded(u.q,5)+'<sup>age</sup>'
        if(theta>1e-6)text+=' and rotate the frame by '+degrees(theta)
        if(Math.abs(1-u.scale)>1e-7)text+=', scaling the radius by '+rounded(u.scale,5)
        pieces.push(text+(ops.length>1&&u.to!==ops[1-j].to?' for '+state(u.to):''))
      }
      line(label,cond,pieces.join('. ')+'.')
    }
    if(r.join)line(state(s)+' ↔ '+state(s),'Same age','Link adjacent sites every '+r.join.period+' layers, starting at age '+r.join.phase+'.')
  })
  el('rules').innerHTML=lines.join('')
  const gate=learned.rules.find(x=>x.test?.key==='span')?.test
  const where=gate?'The early observations place the fork threshold between '+rounded(gate.lo)+' and '+rounded(gate.hi)+'. The fit uses the midpoint. ':''
  const short=group.id==='bryo'&&variant===2&&cut===.5&&!seed
  el('observation').innerHTML=where+(short?
    '<a href="#research/bryo/2/64">Observe 64% of the same colony</a> to narrow the threshold interval.':
    '<a href="#research/bryo/2/50">Try a shorter observation of the flat-tier colony</a> to see how an early fork affects later growth.')
  el('traits').querySelector('tbody').innerHTML=traits.compare(group.id,ref,predicted).map(row=>{
    const format=x=>Number.isFinite(x)?number(rounded(x))+row.unit:'N/A'
    return '<tr><th scope="row">'+row.label+'</th><td>'+format(row.reference)+'</td><td>'+format(row.prediction)+'</td></tr>'
  }).join('')
}
function report(result,edited){
  const {sites,links,rms,common}=result
  el('test-label').textContent=edited?'Edited rule on unseen growth':'Prediction on unseen growth'
  el('percent').innerHTML=pct(sites.f1)
  el('compact').innerHTML=pct(sites.f1)+' on unseen sites'
  el('counts').innerHTML='<span>'+number(sites.hits)+' of '+number(sites.actual)+' sites matched</span>'+
    (links.f1===null?'':'<span>'+number(links.hits)+' of '+number(links.actual)+' crossbars matched</span>')
  const delta=sites.generated-sites.actual
  const text=delta?number(Math.abs(delta))+(delta>0?' extra':' fewer')+' predicted sites. ':''
  const gap=rms===null?'No shared branch addresses.':'Position error of '+rounded(rms*100,3)+'% across '+number(common)+' shared addresses.'
  el('feedback').textContent=text+(sites.f1!==1?gap:'')
}
function redraw(keep){
  editFrame=0
  const edited=levels.some(k=>el(k).value!=='100')
  el('restore').disabled=!edited
  for(const k of levels){
    const input=el(k)
    fill(input)
    input.nextElementSibling.textContent=(input.value/100).toFixed(2)+'×'
  }
  current=edited?adjust(learned):learned
  const predicted=grow(current)
  camera.set(geometry(predicted,ref.nodes[0].profile),reference,mode,keep)
  seek(keep?el('time').value/100:1)
  report(score(ref,predicted,cut),edited)
  rulesText(predicted)
}
function reset(keep){
  cancelAnimationFrame(editFrame)
  for(const key of levels)el(key).value=100
  redraw(keep)
}
function choose(id=group.id,v=variant,c=cut*100,draw=0){
  const hash='#'+['research',id,v,c,draw].join('/').replace(/\/0$/,'')
  if(hash===location.hash)return
  history.pushState(null,'',hash)
  window.openRecovery()
}
function setup(){
  panel.innerHTML=template
  camera=window.growthView(el('view'))
  thumb=window.growthView(el('input'))
  el('input').inert=true
  for(const {id} of examples){
    const b=document.createElement('button')
    b.dataset.id=id
    b.innerHTML='<canvas aria-hidden="true" tabindex="-1" inert></canvas>'+draws[id]
    b.onclick=()=>choose(id,0)
    el('choices').append(b)
    window.growthView(b.firstChild).set(geometry(observe(id)))
  }
  for(const c of cuts){
    const b=document.createElement('button')
    b.textContent=c+'%'
    b.onclick=()=>choose(group.id,variant,c,seed)
    el('cuts').append(b)
  }
  el('variant').onchange=e=>choose(group.id,Number(e.target.value))
  el('random').onclick=()=>choose(group.id,0,cut*100,1+Math.floor(Math.random()*999999))
  el('home').onclick=()=>camera.reset()
  el('play').onclick=togglePlayback
  el('time').oninput=e=>{stop();seek(e.target.value/100)}
  el('observed').onclick=()=>{stop();seek(cut)}
  el('restore').onclick=()=>reset(true)
  el('info').onclick=e=>{
    e.preventDefault()
    el('details').open=true
    el('details').scrollIntoView({block:'start'})
    el('details').querySelector('summary').focus({preventScroll:true})
  }
  for(const b of el('modes').children)b.onclick=()=>setMode(b.dataset.mode)
  for(const key of levels)el(key).oninput=()=>{
    if(mode==='reference')setMode('overlay')
    if(!editFrame)editFrame=requestAnimationFrame(()=>redraw(true))
  }
  el('download').onclick=()=>{
    const a=document.createElement('a')
    const url=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:'application/json'}))
    a.href=url
    a.download='growth-program.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),2000)
  }
  window.addEventListener('hashchange',()=>{if(panel.hidden){request++;stop()}})
}
window.openRecovery=function(){
  if(!camera)setup()
  const token=++request
  stop()
  cancelAnimationFrame(editFrame)
  editFrame=0
  const [,id,v,c,s]=location.hash.split('/')
  const same=group&&group.id===id&&variant===Number(v)&&seed===Number(s||0)
  group=examples.find(g=>g.id===id)||examples[0]
  variant=group.variants[Number(v)]?Number(v):0
  seed=Number.isInteger(+s)&&+s>0&&+s<1e6?+s:0
  cut=(cuts.includes(+c)?+c:64)/100
  const name=seed?'Sample '+seed:group.variants[variant].name
  el('variant').innerHTML=group.variants.map(({name},i)=>'<option value="'+i+'">'+name+'</option>').join('')+
    (seed?'<option value="draw" disabled>'+name+'</option>':'')
  el('variant').value=seed?'draw':variant
  for(const b of el('choices').children)b.setAttribute('aria-pressed',b.dataset.id===group.id)
  for(const b of el('cuts').children)b.setAttribute('aria-pressed',parseInt(b.textContent)===Math.round(cut*100))
  el('busy').hidden=false
  el('busy').textContent='Fitting rules…'
  el('download').disabled=true
  const key=[group.id,variant,seed,cut].join('/')
  requestAnimationFrame(()=>setTimeout(()=>{
    if(token!==request||panel.hidden)return
    try{
      ref=observe(group.id,variant,seed)
      observed=crop(ref,cut)
      if(!samples.has(key)){
        if(samples.size>=40)samples.delete(samples.keys().next().value)
        samples.set(key,solve(observed).program)
      }
      learned=samples.get(key)
      reference=geometry(ref)
      thumb.set(geometry(observed,ref.nodes[0].profile))
      el('cut-label').textContent='Input · '+Math.round(cut*100)+'%'
      el('size').textContent=number(observed.nodes.length)+' of '+number(ref.nodes.length)+' sites'
      el('name').textContent=group.label+' · '+name
      el('summary').textContent=group.description
      el('spacing').hidden=!learned.rules.some(r=>r.test?.key==='span')
      el('time').parentElement.style.setProperty('--fraction',String(cut))
      if(!same)setMode('model')
      reset(same)
      el('busy').hidden=true
      el('download').disabled=false
    }catch(err){
      camera.set(null,null)
      el('percent').textContent='N/A'
      for(const key of ['counts','feedback','rules','compact'])el(key).textContent=''
      el('busy').textContent='Fit failed. Try a longer observation.'
      console.error(err)
    }
  },0))
}
