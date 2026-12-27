// The distribution is exact and fixed at the census horizon. The original
// occupancy histogram follows the generation slider independently.
const freqRows=shapes.bins.map(([k,count,...ids])=>({k,count,ids}))
const mode=freqRows.reduce((a,b)=>a.count>b.count?a:b)
const most=freqRows.at(-1)
const byCount=new Map(freqRows.map(row=>[row.k,row]))
const formHints=new Map()
for(const {k,ids} of freqRows)for(const id of ids)formHints.set(id,k)
for(const [id,k] of Object.entries(shapes.samples))formHints.set(Number(id),k)
let links,members=[],displayed,distPlot,highlight,points=[],loadingIndex=false

const formsLabel=n=>fmt(n)+(n===1?' geometry':' geometries')
const frequencyLabel=row=>formsLabel(row.count)+' with '+plural(row.k,'program')+(row.count>1?' each':'')
const selectedRow=()=>byCount.get(members.length||formHints.get(subject?.id))
function drawFrequency(){
  if(!distPlot||panel.hidden||el('geometry').hidden)return
  const width=distPlot.clientWidth,height=distPlot.clientHeight
  if(width<80||height<60)return
  const ratio=Math.min(3,window.devicePixelRatio||1)
  distPlot.width=Math.round(width*ratio)
  distPlot.height=Math.round(height*ratio)
  const ctx=distPlot.getContext('2d')
  ctx.scale(ratio,ratio)
  const l=44,r=width-15,t=11,b=height-25
  const x=k=>l+(r-l)*Math.log(k)/Math.log(most.k)
  const y=c=>b-(b-t)*Math.log(c)/Math.log(mode.count)
  const short=n=>n>=1e6?n/1e6+'M':n>=1000?n/1000+'k':String(n)
  ctx.font='12px "Segoe UI",sans-serif'
  ctx.textAlign='right'
  ctx.textBaseline='middle'
  for(const n of [1,100,1e4,1e6]){
    ctx.fillStyle='#303030'
    ctx.fillRect(l,y(n),r-l,1)
    ctx.fillStyle='#bcbcbc'
    ctx.fillText(short(n),l-9,y(n))
  }
  ctx.textAlign='center'
  const ticks=width<330?[1,10,100,1000,10000]:[1,4,16,64,256,1000,4000,16000]
  for(const k of ticks){
    ctx.fillStyle='#aaa'
    ctx.fillText(short(k),x(k),b+16)
  }
  const selected=selectedRow()
  points=freqRows.map(row=>({row,x:x(row.k),y:y(row.count)}))
  function dot(px,py,size,fill){
    ctx.beginPath()
    ctx.arc(px,py,size,0,2*Math.PI)
    ctx.fillStyle=fill
    ctx.fill()
  }
  for(const p of points){
    ctx.fillStyle='#ffffff20'
    ctx.fillRect(p.x-.5,p.y,1,b-p.y)
    dot(p.x,p.y,2.1,'#b4b4b4')
  }
  for(const row of [selected,highlight])if(row){
    const a=x(row.k),v=y(row.count)
    ctx.fillStyle='#fafafa'
    ctx.fillRect(a-.65,v,1.3,b-v)
    dot(a,v,6,'#101010')
    dot(a,v,4.4,'#fff')
  }
  const tip=el('tip')
  tip.hidden=!highlight
  if(highlight){
    tip.textContent=plural(highlight.k,'program')+' · '+formsLabel(highlight.count)
    tip.style.left=Math.max(0,Math.min(width-tip.offsetWidth,x(highlight.k)-tip.offsetWidth/2))+'px'
    tip.style.top=(y(highlight.count)<38?y(highlight.count)+10:y(highlight.count)-34)+'px'
  }
  el('selected').textContent=selected?frequencyLabel(selected):'Choose a point to see its count'
  el('next-form').disabled=!selected||selected.count===1
  if(selected){
    distPlot.setAttribute('aria-valuenow',selected.k)
    distPlot.setAttribute('aria-valuetext',frequencyLabel(selected))
  }
  for(const [key,k] of [['single',1],['common',mode.k],['max',most.k]]){
    el(key).setAttribute('aria-pressed',String(selected?.k===k))
  }
}

function locatePoint(event){
  const rect=distPlot.getBoundingClientRect()
  const distance=p=>(event.clientX-rect.left-p.x)**2+(event.clientY-rect.top-p.y)**2
  return points.reduce((a,b)=>distance(a)<distance(b)?a:b).row
}

function selectFrequency(row){
  if(!row)return
  stop()
  depth=last
  const index=row.ids.indexOf(members[0]||subject.id)
  selectProgram(row.ids[(index+1)%row.ids.length],true)
}

function updateGroup(){
  members=links?membersOf(links,subject.id):[]
  if(links){
    el('same').textContent=members.length===1?'Only program for this geometry':
      'Same geometry · '+fmt(members.indexOf(subject.id)+1)+' of '+fmt(members.length)
    el('prev').disabled=el('next').disabled=members.length<=1
    el('same').title='The first generator is program #'+members[0]
  }
  highlight=null
  drawFrequency()
}

function displayGeometry(match){
  const axes=match?matchingPose(displayed,subject.edges,ROT):undefined
  displayed=aligned(subject,axes)
  view.set(displayed,depth,match)
  updateGroup()
}
function stepGroup(delta){
  if(members.length<2)return
  stop()
  const i=(members.indexOf(subject.id)+members.length+delta)%members.length
  selectProgram(members[i],false,true)
}

async function fetchMembership(){
  if(loadingIndex||links)return
  loadingIndex=true
  const status=el('same')
  status.textContent='Loading matching programs…'
  try{
    const embedded=document.getElementById('rs-packed')
    let stream
    if(embedded){
      const bytes=Uint8Array.from(atob(embedded.textContent),c=>c.charCodeAt(0))
      stream=new Blob([bytes]).stream()
    }else{
      const response=await fetch('research/membership.bin')
      if(!response.ok)throw Error('Membership file unavailable')
      stream=response.body
    }
    const packed=stream.pipeThrough(new DecompressionStream('gzip'))
    links=decodeMembership(new Uint8Array(await new Response(packed).arrayBuffer()),shapes.total,shapes.unique)
    updateGroup()
  }catch(error){
    console.error(error)
    status.innerHTML='Program index unavailable. <button>Retry</button>'
    status.firstElementChild.onclick=fetchMembership
  }finally{
    loadingIndex=false
  }
}

function setupGeometry(){
  distPlot=el('frequency')
  el('distinct').textContent=fmt(shapes.unique)
  el('modal').textContent=(mode.count*100/shapes.unique).toFixed(1)+'%'
  el('result').textContent=formsLabel(freqRows[0].count)+' have only one program each. The wireframe of a unit cube occurs most often, with '+plural(most.k,'program')+'. At generation four, program #109 has reached all eight corners while #113 has reached six. By generation eight both have traced all twelve edges.'
  distPlot.setAttribute('aria-valuemin',1)
  distPlot.setAttribute('aria-valuemax',most.k)
  distPlot.onpointermove=e=>{highlight=locatePoint(e);drawFrequency()}
  distPlot.onpointerleave=()=>{highlight=null;drawFrequency()}
  distPlot.onclick=e=>selectFrequency(locatePoint(e))
  distPlot.onkeydown=e=>{
    const i=freqRows.indexOf(selectedRow())
    const next={Home:0,End:freqRows.length-1,ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i+1,ArrowDown:i-1}[e.key]
    if(next!==undefined){
      e.preventDefault()
      selectFrequency(freqRows[next])
    }
  }
  new ResizeObserver(drawFrequency).observe(distPlot)
  function setMode(geometry){
    el('show-geometry').setAttribute('aria-pressed',String(geometry))
    el('show-sites').setAttribute('aria-pressed',String(!geometry))
    el('occupancy').hidden=geometry
    el('geometry').hidden=!geometry
    if(geometry){
      filter=0
      distribution()
      drawFrequency()
    }else refresh()
  }
  el('show-geometry').onclick=()=>setMode(true)
  el('show-sites').onclick=()=>setMode(false)
  el('next-form').onclick=()=>selectFrequency(selectedRow())
  el('single').onclick=()=>selectFrequency(freqRows[0])
  el('common').onclick=()=>selectFrequency(mode)
  el('max').onclick=()=>selectFrequency(most)
  el('next').onclick=()=>stepGroup(1)
  el('prev').onclick=()=>stepGroup(-1)
  el('frequency-csv').onclick=()=>download('programs-per-geometry.csv','text/csv',
    'programs_per_geometry,geometries,programs\r\n'+freqRows.map(r=>[r.k,r.count,r.k*r.count].join(',')).join('\r\n'))
  fetchMembership()
}
