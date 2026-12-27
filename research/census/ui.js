const panel=document.querySelector('#research')
const el=id=>panel.querySelector('#rs-'+id)
const fmt=n=>n.toLocaleString('en-US')
const plural=(n,what)=>fmt(n)+' '+what+(n===1?'':'s')
const {counts:totals,depth:last,histogram,byStructure}=censusData
const samples=[368,63,6847286,5417183,10470009,11414940]
const high=histogram.filter(row=>row[0]===last).sort((a,b)=>b[3]-a[3])[0]
const recordIds=censusData.records.groups.flat()
let subject,view,chart,depth=last,filter=0,timer,logged=true,bins,sorted,hover,recordMode=false
function aligned(p,axes=censusData.records.poses[p.id]){
  if(!axes)return p.edges
  const xyz=(v,k)=>axes.map(i=>(i<3?1:-1)*v[k+i%3])
  return p.edges.map(e=>[...xyz(e,0),...xyz(e,3),e[6]])
}
const snap=()=>subject.snapshots[depth-1]
const allAt=n=>histogram.filter(row=>row[0]===depth&&(!n||row[1]===n))

function distribution(){
  bins=new Map()
  let total=0
  for(const [,,,x,count,...ids] of allAt(filter)){
    const b=bins.get(x)||{x,count:0,ids:[]}
    b.count+=count
    b.ids.push(...ids)
    total+=count
    bins.set(x,b)
  }
  sorted=[...bins.values()].sort((a,b)=>a.x-b.x)
  el('scope').textContent=plural(total,'program')
  hover=null
  el('pop').hidden=true
  el('states').value=String(filter)
}

const axisPad=44
function drawChart(){
  if(!subject||panel.hidden)return
  const width=chart.clientWidth,height=chart.clientHeight
  if(!width)return
  const scale=Math.min(devicePixelRatio||1,3)
  chart.width=Math.round(width*scale)
  chart.height=Math.round(height*scale)
  const ctx=chart.getContext('2d')
  ctx.scale(scale,scale)
  const max=sorted.at(-1).x, peak=Math.max(...sorted.map(b=>b.count))
  const selected=snap().sites,py=height-23,h=py-12
  const w=width-axisPad-12,unit=w/max
  const x=v=>axisPad+unit*(v-.5)
  const transform=v=>logged?Math.log1p(v):v
  const y=v=>py-h*transform(v)/transform(peak)
  ctx.font='12px "Segoe UI",sans-serif'
  ctx.textBaseline='middle'
  ctx.textAlign='right'
  const short=new Intl.NumberFormat('en',{notation:'compact',maximumSignificantDigits:2})
  for(const value of [peak,logged?Math.round(Math.sqrt(peak)):Math.round(peak/2),0]){
    ctx.fillStyle='#a7a7a7'
    ctx.fillText(short.format(value),axisPad-8,y(value))
    ctx.fillStyle='#282828'
    ctx.fillRect(axisPad,y(value),w,1)
  }
  ctx.textAlign='center'
  for(let b of sorted){
    const barWidth=Math.min(38,Math.max(.75,unit*.86))
    ctx.fillStyle=b.x===selected?'white':b.x===hover?'#eee':'#929292'
    ctx.fillRect(x(b.x)-barWidth/2,y(b.count),barWidth,Math.max(1,py-y(b.count)))
  }
  const spacing=max>8?Math.max(1,Math.round(max/5)):1
  ctx.fillStyle='#aaa'
  for(let v=1;v<max;v+=spacing){
    if(x(max)-x(v)<30)break
    ctx.fillText(String(v),x(v),py+16)
  }
  ctx.fillText(String(max),x(max),py+16)
  ctx.fillStyle='#fff'
  ctx.fillRect(x(selected)-1,2,2,py-1)
  ctx.beginPath()
  ctx.arc(x(selected),y(bins.get(selected).count),4,0,Math.PI*2)
  ctx.fill()
  if(hover) {
    const tip=el('pop')
    tip.hidden=false
    tip.textContent=plural(hover,'site')+' · '+plural(bins.get(hover).count,'program')
    tip.style.left=Math.min(width-tip.offsetWidth,Math.max(0,x(hover)-tip.offsetWidth/2))+'px'
  }
  for(const [k,v] of Object.entries({min:sorted[0].x,max,now:selected,text:plural(selected,'site')}))
    chart.setAttribute('aria-value'+k,v)
}

function selectProgram(id,resetFilter=false,match=false){
  if(!Number.isSafeInteger(id)||id<1||id>totals.canonical)return
  subject=replay(censusData,id)
  if(resetFilter||(filter&&subject.n!==filter)) filter=0
  distribution()
  el('id').value=id
  el('id').setCustomValidity('')
  displayGeometry(match)
  el('rules').innerHTML=subject.code.map(([name,row])=>row.length?row.map(({state,move,rotation})=>
    '<tr><td>'+name+'</td><td>'+move+'</td><td>'+rotation+'</td><td>'+state+'</td></tr>').join(''):
    '<tr><td>'+name+'</td><td colspan="3">Stop</td></tr>').join('')
  const group=censusData.records.groups.findIndex(g=>g.includes(id))
  el('meta').textContent='Program #'+id+' · Structure '+subject.structure+' of '+byStructure.length+' · '+plural(subject.orbit,'orientation')+(group<0?'':' · Form '+'AB'[group])
  for(const btn of el('gallery').children)btn.setAttribute('aria-pressed',String(+btn.dataset.id===id))
  refresh()
}

function refresh(){
  const {sites,dim,lines}=snap()
  el('values').innerHTML=[plural(subject.n,'state'),plural(sites,'site'),plural(lines,'segment'),dim+'D']
    .map(v=>'<span>'+v+'</span>').join('')
  el('generation').value=depth
  el('generation').style.setProperty('--progress',(depth-1)/(last-1)*100+'%')
  el('depth').textContent=depth+' / '+last
  el('observed').textContent='Generation '+depth
  const bin=bins.get(sites)
  el('bin').textContent=plural(sites,'site')+' · '+plural(bin.count,'program')
  el('cycle').disabled=bin.ids.length===1&&bin.ids[0]===subject.id
  if(!el('occupancy').hidden)drawChart()
  if(!panel.hidden){
    const hash='#research/'+subject.id+'/'+depth
    if(location.hash!==hash)history.replaceState(null,'',hash)
    document.querySelector('[data-view="research"]')?.setAttribute('href',hash)
  }
}
function changeDepth(t){
  depth=t
  distribution()
  view.depth(t)
  refresh()
}
function stop(){
  clearInterval(timer)
  timer=null
  el('play').setAttribute('aria-label','Play growth')
  el('play').innerHTML='<svg viewBox="0 0 18 18"><path fill="currentColor" d="M5 3L15 9L5 15Z"/></svg>'
}
function choose(x){
  stop()
  const ids=bins.get(x).ids
  selectProgram(ids[(ids.indexOf(subject.id)+1)%ids.length])
}
function hit(event){
  const p=(event.clientX-chart.getBoundingClientRect().left-axisPad)/(chart.clientWidth-axisPad-12)
  const x=p*sorted.at(-1).x+.5
  return sorted.reduce((b,c)=>Math.abs(c.x-x)<Math.abs(b.x-x)?c:b).x
}
function download(name,mime,content){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type:mime}))
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}

let miniatures=[]
function gallery(){
  miniatures.forEach(v=>v.destroy())
  miniatures=[]
  const box=el('gallery')
  box.replaceChildren()
  box.classList.toggle('records',recordMode)
  el('finding').hidden=!recordMode
  el('record').innerHTML=recordMode?'Selected programs ↩':'View all '+recordIds.length+' with '+high[3]+' sites ↗'
  el('record').previousElementSibling.textContent=recordMode?'Most occupied sites':'Selected programs'
  for(const id of recordMode?recordIds:samples){
    const example=replay(censusData,id), final=example.snapshots.at(-1)
    const btn=document.createElement('button')
    const label=recordMode?'Form '+(censusData.records.partners.includes(id)?'B':'A'):final.sites+' sites · '+final.dim+'D'
    btn.innerHTML='<canvas aria-hidden="true" data-ink="light"></canvas><b>#'+id+'</b><span>'+label+'</span>'
    btn.dataset.id=id
    btn.setAttribute('aria-pressed',String(id===subject?.id))
    btn.onclick=()=>{
      stop()
      depth=last
      selectProgram(id,true)
      if(el('view').getBoundingClientRect().top<0)panel.querySelector('.rs-specimen').scrollIntoView({block:'center'})
    }
    box.append(btn)
    const v=window.specimenView(btn.firstChild)
    v.set(aligned(example),last)
    miniatures.push(v)
  }
}

function setup(){
  panel.innerHTML=template
  view=window.specimenView(el('view'))
  chart=el('bars')
  el('total').textContent=fmt(totals.canonical)
  setupGeometry()
  el('counts').innerHTML=[['Labeled programs',totals.raw],['All states reachable',totals.reachable],
    ['Fixed state names',totals.named],['Fixed local frames',totals.framed],['Up to global rotation',totals.canonical]]
    .map(([label,n])=>'<div><dt>'+label+'</dt><dd>'+fmt(n)+'</dd></div>').join('')
  el('checks').textContent='Run '+censusData.version+' covers '+byStructure.length+' ordered transition structures. Each started from a single occupied site. After every generation the histogram sums to '+fmt(totals.canonical)+' programs, in agreement with an independent count using Burnside’s lemma.'
  gallery()
  el('record').onclick=()=>{
    stop()
    recordMode=!recordMode
    gallery()
    depth=last
    selectProgram(recordMode?recordIds[0]:samples[0],true)
  }
  el('play').onclick=()=>{
    if(timer)return stop()
    if(depth===last)changeDepth(1)
    el('play').setAttribute('aria-label','Pause growth')
    el('play').innerHTML='<svg viewBox="0 0 18 18"><path stroke-width="3" d="M6 3V15M12 3V15"/></svg>'
    timer=setInterval(()=>{
      if(!panel.hidden)changeDepth(depth+1)
      if(depth===last||panel.hidden)stop()
    },710)
  }
  el('generation').oninput=e=>{stop();changeDepth(+e.target.value)}
  el('id').oninput=e=>e.target.setCustomValidity('')
  el('id').onfocus=e=>e.target.select()
  el('find').onsubmit=e=>{
    e.preventDefault()
    const id=Number(el('id').value.replace(/[, #]/g,''))
    if(!Number.isSafeInteger(id)||id<1||id>totals.canonical){
      el('id').setCustomValidity('Enter an ID from 1 to '+fmt(totals.canonical)+'.')
      return el('id').reportValidity()
    }
    stop()
    selectProgram(id)
  }
  el('random').onclick=()=>{
    stop()
    const subset=byStructure.filter((b,i)=>!filter||catalog[i].n===filter)
    const low=subset[0].first,end=subset.at(-1)
    selectProgram(low+Math.floor(Math.random()*(end.first+end.seen-low)))
  }
  el('states').onchange=e=>{
    stop()
    filter=+e.target.value
    const id=samples.find(id=>replay(censusData,id).n===filter)
    selectProgram(filter&&filter!==subject.n?id:subject.id)
  }
  el('reset').onclick=view.reset
  el('cycle').onclick=()=>choose(snap().sites)
  el('log').onclick=()=>{
    logged=!logged
    el('log').setAttribute('aria-pressed',String(logged))
    drawChart()
  }
  chart.onpointermove=e=>{hover=hit(e);drawChart()}
  chart.onpointerleave=()=>{hover=null;el('pop').hidden=true;drawChart()}
  chart.onclick=e=>choose(hit(e))
  chart.onkeydown=e=>{
    const i=sorted.findIndex(b=>b.x===snap().sites)
    const next={Home:0,End:sorted.length-1,ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i+1,ArrowDown:i-1}[e.key]
    if(next!==undefined){
      e.preventDefault()
      if(sorted[next])choose(sorted[next].x)
    }
  }
  new ResizeObserver(drawChart).observe(chart)
  el('save').onclick=()=>download('program-'+subject.id+'.json','application/json',
    JSON.stringify({run:censusData.version,generation:depth,finalGeometry:members.length?{firstId:members[0],programs:members.length}:null,...subject},null,2))
  el('csv').onclick=()=>download('growth-census.csv','text/csv',
    'generation,states,dimension,occupied_sites,programs,example_ids\r\n'+
    histogram.map(([g,n,d,x,count,...ids])=>[g,n,d,x,count,ids.join(' ')].join(',')).join('\r\n'))
  window.addEventListener('hashchange',()=>{if(panel.hidden)stop()})
}

window.openCensus=function(){
  if(!view){
    recordMode=recordIds.includes(Number(location.hash.split('/')[1]))
    setup()
  }
  stop()
  const [,raw,t]=location.hash.split('/')
  depth=Number.isInteger(+t)&&+t>=1&&+t<=last?+t:(subject?depth:last)
  const id=Number.isInteger(+raw)&&+raw>=1&&+raw<=totals.canonical?+raw:subject?.id||samples[0]
  selectProgram(id)
}
