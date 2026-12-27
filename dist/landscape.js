(() => {
'use strict'
const {models,terrain:createTerrain,climb}=PerformanceModel
const initial=family=>models[family].start.map(point=>point.slice())
const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,value))
const ratio=.755
let flat=false, low=0, high=1
let ox,oy,xu,xv,yu,yv,yz
function projection(){
  // Use one oblique and one orthographic view of exactly the same surface.
  ;[ox,oy,xu,xv,yu,yv,yz]=flat
    ? [.11,.641,.789,0,0,-.53,0]
    : [.091,.469,.571,.274,.177,-.128,.286]
}
projection()
const scaled=z=>(z-low)/(high-low)
const project=(u,v,z=low)=>[ox+xu*u+xv*v,oy+yu*u+yv*v-yz*scaled(z)]
function gridLine(v, step, count, weight) {
  const s=step*count
  const d=Math.abs(v*count-Math.round(v*count))
  return clamp((weight+0.65-d/s)*0.95)*clamp(1.6-s*1.6)
}
// Invert the oblique projection one screen column at a time. At a fixed
// screen x, u is determined by v. Sweep from the front towards the back,
// keeping the first visible layer and its v coordinate for pointer picking.
function paint(image, zmap, density, terrain) {
  const {data,width}=image
  const a={}, b={}
  const steps=Math.round(width*(flat?.32:.24))
  const stretch=1/(high-low)
  for(let i=0;i<width;i++) {
    const x=(i+0.5)/width-ox
    if(x<0||x>xu+xv)continue
    const front=flat?0:Math.max((x-xu)/xv,0)
    const back=flat?1:Math.min(x/xv,1)
    if(front>=back) continue
    const u0=(x-xv*front)/xu
    terrain(u0,front,a)
    let y0=oy+yu*u0+yv*front-yz*scaled(a.z)
    let row=Math.floor(y0*width-0.5)
    const t0=oy+yu*u0+yv*front
    for(let j=row+1;j<t0*width;j++){
      const pos=4*(j*width+i)
      const frac=(j/width-y0)/(t0-y0)
      const edge=front>0?front:u0
      const pattern=gridLine(edge,1/(width*(front>0?xv:xu)),front>0?45:76,.27*density)
      const shade=(front>0?18:24)+(1-frac)*(21+pattern*35)-(front>0?5:0)
      data[pos]=data[pos+1]=data[pos+2]=shade
      data[pos+3]=255
    }
    const n=Math.ceil((back-front)*steps)
    const dv=(back-front)/n
    for(let k=1;k<=n;k++){
      const v=front+dv*k, u=(x-xv*v)/xu
      terrain(u,v,b)
      const y=oy+yu*u+yv*v-yz*scaled(b.z)
      for(;row+0.5>=y*width;row--) {
        const t=((row+0.5)/width-y)/(y0-y)
        const vp=v-dv*t,up=(x-xv*vp)/xu
        const z=scaled(b.z+t*(a.z-b.z))
        const du=(b.du+t*(a.du-b.du))*stretch,dvz=(b.dv+t*(a.dv-b.dv))*stretch
        const pyu=yu-yz*du, pyv=yv-yz*dvz
        // Convert a pixel width to local parameter units so the same
        // engraved lines stay legible across steep and shallow slopes.
        const inv=1/(width*Math.max(0.001,xv*pyu-xu*pyv))
        const su=Math.sqrt(pyv*pyv+xv*xv)*inv,sv=Math.sqrt(pyu*pyu+xu*xu)*inv
        const dzx=du*pyv-dvz*pyu,dzy=xu*dvz-xv*du
        const sz=Math.sqrt(dzx*dzx+dzy*dzy)*inv
        const mesh=Math.max(gridLine(up,su,76,0.25*density),gridLine(vp,sv,45,0.22*density))
        const major=gridLine(z,sz,10,0.45*density)
        const minor=gridLine(z,sz,40,0.2*density)
        const light=clamp((.84+.36*du+.15*dvz)/Math.sqrt(1+.35*du*du+.42*dvz*dvz))
        const rim=clamp(1-(xv*pyu-xu*pyv)*7)
        const relief=flat?12+202*z:8+14*light+(48+196*light)*z**1.8+44*rim
        const ink=1-1.87*clamp((relief-115)/48)
        const shine=flat?.83:.52+light*.48
        const grain=((i*3061+row*541+row*i*1729)%127-63)/18
        const line=ink*shine*(major*99+minor*62+mesh*67)
        const idx=row*width+i
        zmap[idx]=vp
        data[4*idx]=data[4*idx+1]=data[4*idx+2]=relief+line+grain
        data[4*idx+3]=255
      }
      y0=y; a.z=b.z; a.du=b.du; a.dv=b.dv
    }
  }
}

let switchModel
window.initLandscape = function initLandscape(family='plant'){
  if (switchModel) return switchModel(family)
  const root=document.getElementById('landscape')
  root.innerHTML=`
    <div class="relief-copy">
      <div class="family-slot"></div>
      <h1 id="relief-title">Adaptive <em>landscape</em></h1>
      <p class="relief-intro"></p>
    </div>
    <div class="relief-controls">
      <div class="relief-row">
        <label class="weight-label" for="weight">Selection weights</label>
        <button class="relief-reset" type="button" aria-label="Reset landscape"><svg><use href="#refresh"/></svg>Reset</button>
      </div>
      <div class="relief-row relief-endpoints"><span></span><span></span></div>
      <input id="weight" type="range" min="0" max="100" value="40">
      <div id="space-control" hidden>
        <label for="spacing-index">Fork spacing <output for="spacing-index">20</output></label>
        <input id="spacing-index" type="range" min="12" max="42" value="20">
      </div>
      <div class="relief-readout" role="group" aria-label="Choose a population to move">
        <button type="button" class="relief-pop" aria-pressed="true">
          <span>1</span><canvas width="118" height="118" aria-hidden="true"></canvas>
          <span>Model score<strong>0.00</strong></span>
        </button>
        <button type="button" class="relief-pop" aria-pressed="false">
          <span>2</span><canvas width="118" height="118" aria-hidden="true"></canvas>
          <span>Model score<strong>0.00</strong></span>
        </button>
      </div>
      <div class="relief-actions">
        <button type="button" class="relief-run"><svg viewBox="0 0 16 16"><path d="M3 2 13 8 3 14Z"/></svg><span>Run selection</span></button>
        <button type="button" class="relief-step">Step</button>
        <button type="button" class="relief-inspect">Inspect form<svg viewBox="0 0 16 16"><path d="M3 13 13 3M3 3h10v10"/></svg></button>
      </div>
      <p class="relief-outcome" role="status">Choose a population and click the surface to place it. Run selection to follow both paths uphill.</p>
    </div>
    <figure class="relief-figure">
      <div class="plot-actions">
        <button class="explain" aria-haspopup="dialog"><svg><use href="#info"/></svg>How it works</button>
        <div class="view-switch" role="group" aria-label="Landscape view">
          <button aria-pressed="true" aria-label="3D view">3D</button>
          <button aria-pressed="false" aria-label="2D view">2D</button>
        </div>
      </div>
      <div class="relief-plot">
        <canvas aria-hidden="true"></canvas>
        <canvas tabindex="0" role="application" aria-label="Move the selected population with the arrow keys."></canvas>
      </div>
      <figcaption>
        <div class="position"><b class="pop-tag">1</b><span class="relief-traits"></span></div>
        <div class="scores">
          <div><span></span><strong></strong><i></i></div>
          <div><span></span><strong></strong><i></i></div>
        </div>
      </figcaption>
    </figure>
    <dialog id="method" aria-labelledby="method-name">
      <div class="bar-reader">
        <div class="eyebrow">Model notes</div>
        <button aria-label="Close model notes" class="tool"><svg><use href="#cross"/></svg></button>
      </div>
      <article>
        <h2 id="method-name"></h2>
        <p id="detail-value"></p>
        <div id="task-note"></div>
        <h3>Following a population</h3>
        <p>Height represents a model score from 0 to 1. The bars show how well the selected form performs each task and the slider sets the weight of each task. At equal weights, the score is the square root of their product.</p>
        <p class="formula"></p>
        <p>At each step the population moves to a nearby form with a higher score. The arrows below the plot compare the starting and current scores. When no step improves the combined score, the walk stops. The surface rescales vertically to make differences visible. Switch to 2D to reach forms behind a ridge.</p>
        <p>These scores estimate performance in the model. They cannot predict how many descendants a population will leave. The explorer rounds the selected form to the nearest slider settings.</p>
      </article>
    </dialog>
  `
  const element=selector=>root.querySelector(selector)
  const [surface,overlay]=root.querySelectorAll('.relief-plot canvas')
  const [base,ctx]=[surface,overlay].map(c=>c.getContext('2d'))
  const slider=element('#weight')
  const spacing=element('#spacing-index')
  const notes=element('#method')
  const indicators=[...root.querySelectorAll('.scores>div')]
  const toggle=[...root.querySelectorAll('.view-switch button')]
  const pop=[...root.querySelectorAll('.relief-pop')]
  const thumbnails=pop.map(p=>p.querySelector('canvas'))
  const summary=element('.relief-traits')
  const inspect=element('.relief-inspect')
  const run=element('.relief-run')
  const step=element('.relief-step')
  const message=element('.relief-outcome')
  const hint=message.textContent
  const motion=matchMedia('(prefers-reduced-motion: reduce)')

  const snapshots=new Map()
  let starts, active, terrain, paths, end, frame
  let axesLabels, selectedParams, shown=[], paintedAt=0
  let zmap, drawJob, refineJob, playJob, playing=false
  let width, size

  function drawSurface(quick=false){
    if(!surface.clientWidth || !root.getClientRects().length) return
    const w=quick?440:Math.min(1560,Math.round(surface.clientWidth*Math.max(1.45,devicePixelRatio)))
    surface.width=w
    surface.height=Math.ceil(w*ratio)
    zmap=new Float32Array(w*surface.height).fill(-1)
    const image=base.createImageData(w,surface.height)
    paint(image,zmap,w/surface.clientWidth,terrain)
    base.putImageData(image,0,0)
  }

  // Redraw only the high-resolution foreground while the populations move.
  function redraw(){
    if(!size) return
    ctx.setTransform(width/size,0,0,width/size,0,0)
    ctx.clearRect(0,0,size,size)
    const xy=point=>project(point.u,point.v,point.z).map(x=>x*size)
    const at=(u,v,z)=>project(u,v,z).map(x=>x*size)
    const line=(a,b)=>{
      ctx.beginPath()
      ctx.moveTo(...a)
      ctx.lineTo(...b)
      ctx.stroke()
    }
    const dot=(x,y,r,fill,edge,lw)=>{
      ctx.beginPath()
      ctx.arc(x,y,r,0,2*Math.PI)
      ctx.fillStyle=fill
      ctx.fill()
      if(edge){
        ctx.strokeStyle=edge
        ctx.lineWidth=lw
        ctx.stroke()
      }
    }
    const compact=size<500
    const labelSize=compact?11:14
    const typeface=getComputedStyle(root).fontFamily
    ctx.save()
    ctx.lineWidth=1
    ctx.strokeStyle='#ffffff75'
    ctx.textAlign='center'
    ctx.fillStyle='#e2e2e2'
    const origin=at(0,0), corner=at(1,0)
    const axes=[
      [origin,corner,axesLabels[0]],
      [corner,at(1,1),axesLabels[1]]
    ]
    if(flat){
      const a=at(0,0), b=at(0,1)
      const scale=ctx.createLinearGradient(...a,...b)
      scale.addColorStop(0,'#111')
      scale.addColorStop(1,'#ddd')
      ctx.fillStyle=scale
      ctx.fillRect(a[0]-9,b[1],5,a[1]-b[1])
      ctx.fillStyle='#e2e2e2'
      axes.push([[a[0]-12,a[1]],[b[0]-12,b[1]],['Score',low.toFixed(1),high.toFixed(1)]])
    }else axes.push([origin,at(0,0,high),['Score',low.toFixed(1),high.toFixed(1)]])
    axes.forEach(([a,b,[label,first,last]],idx)=>{
      const length=Math.hypot(b[0]-a[0],b[1]-a[1])
      const side=idx===2?-1:1
      ctx.save()
      ctx.translate(...a)
      ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]))
      line([0,0],[length,0])
      const n=idx===2?10:12
      for(let i=0;i<=n;i++){
        const t=i*length/n
        line([t,0],[t,side*(i%(n/2)?3:7)])
      }
      const pad=compact?16:22
      ctx.font=labelSize+'px '+typeface
      const tight=compact && idx===1 && !flat
      ctx.fillText(label,length/2,side*(tight?pad+10:pad)+4,length-(tight?10:compact?42:64))
      ctx.fillStyle='#aaa'
      ctx.font=(compact?10:12)+'px Consolas,monospace'
      ctx.textAlign='left'
      ctx.fillText(first,0,side*(tight?pad-4:pad)+4)
      ctx.textAlign='right'
      ctx.fillText(last,length,side*(tight?pad-4:pad)+4)
      ctx.restore()
    })
    ctx.restore()

    const heads=paths.map(path=>xy(path[Math.min(frame,path.length-1)]))
    paths.forEach((path,index)=>{
      const count=Math.min(frame,path.length-1)
      const start=xy(path[0])
      if(!count) return
      ctx.save()
      ctx.lineJoin='round'
      ctx.lineCap='round'
      ctx.beginPath()
      ctx.moveTo(...start)
      for(let i=1;i<=count;i++) ctx.lineTo(...xy(path[i]))
      ctx.lineWidth=4
      ctx.strokeStyle='#000'
      ctx.stroke()
      ctx.strokeStyle='#fff'
      if(index)ctx.setLineDash([4,4])
      ctx.lineWidth=2
      ctx.stroke()
      ctx.setLineDash([])
      dot(...start,4,'#111','#fff',1.8)
      ctx.restore()
    })

    const r=compact?10:12
    const close=Math.hypot(heads[0][0]-heads[1][0],heads[0][1]-heads[1][1])<r*2.8
    heads.forEach(([x,y],i)=>{
      ctx.save()
      const color=i?'#060606':'white',ink=i?'white':'#060606'
      if(close){
        const side=(heads[0][0]<=heads[1][0]?1:-1)*(i===0?-1:1)
        const newX=clamp(x+side*1.45*r,r+5,size-r-5)
        const newY=y+(y<r*3.6?2:-2)*r
        ctx.strokeStyle='#000'
        ctx.lineWidth=2
        line([x,y],[newX,newY])
        dot(x,y,3,color,'#000',1)
        x=newX
        y=newY
      }
      ctx.shadowColor='#000'
      ctx.shadowBlur=8
      dot(x,y,r,color,ink,1.6)
      ctx.shadowBlur=0
      if(active===i){
        ctx.lineWidth=1.5
        ctx.strokeStyle='#fff'
        ctx.beginPath()
        ctx.arc(x,y,r+3,0,2*Math.PI)
        ctx.stroke()
      }
      ctx.textAlign='center'
      ctx.textBaseline='middle'
      ctx.font='600 '+labelSize+'px '+typeface
      ctx.fillStyle=ink
      ctx.fillText(String(i+1),x,y+.5)
      ctx.restore()
    })
  }

  function update(){
    const model=models[family]
    const done=frame===end
    const points=paths.map(p=>p[Math.min(frame,p.length-1)])
    const now=performance.now()
    const paintThumbs=!playing || done || now-paintedAt>=145
    points.forEach((p,i)=>{
      const params=model.traits(p.u,p.v,+spacing.value)
      const traits=model.describe(params)
      const score=p.z.toFixed(3)
      pop[i].querySelector('strong').textContent=score
      pop[i].setAttribute('aria-pressed',String(active===i))
      pop[i].setAttribute('aria-label',`Population ${i+1}. Score ${score}. ${traits}`)
      pop[i].title=traits
      if(paintThumbs && shown[i]!==JSON.stringify(params)){
        Bio.thumbnail(thumbnails[i],family,params)
        shown[i]=JSON.stringify(params)
      }
      if(active===i){
        selectedParams=params
        summary.textContent=traits
        const measures=model.measure(p.u,p.v,+spacing.value)
        const pair=[measures.a,measures.b]
        const before=model.measure(...starts[i],+spacing.value)
        const original=[before.a,before.b]
        indicators.forEach((el,k)=>{
          const percent=(pair[k]*100).toFixed(1)+'%'
          el.querySelector('span').textContent=model.tasks[k]
          const start=(100*original[k]).toFixed(1)+'%'
          el.querySelector('strong').innerHTML=(frame?'<small>'+start+' → </small>':'')+percent
          el.title=frame?'Initial score '+start+' · Current score '+percent:'Task score for population '+(i+1)
          el.querySelector('i').style.setProperty('--score',percent)
        })
        const mark=element('.pop-tag')
        mark.textContent=String(i+1)
        mark.classList.toggle('dark',i===1)
        const raw=model.details(measures)
        summary.title=raw
        element('#detail-value').textContent='Population '+(i+1)+' · '+raw
        const limits=element('#limits')
        if(limits){
          const status=(x,l,h)=>x<l?'below':x>h?'above':'within'
          limits.textContent='The area index is '+status(measures.area,.5,7)+' the reported range and branch density is '+status(measures.density,25,60)+' its range.'
        }
        element('.formula').innerHTML='Score ≈ '+pair[0].toFixed(3)+'<sup>'+(1-slider.value/100).toFixed(2)+'</sup> × '+pair[1].toFixed(3)+'<sup>'+(slider.value/100).toFixed(2)+'</sup> ≈ '+score
        inspect.title='Inspect population '+(i+1)+' in the explorer'
        overlay.setAttribute('aria-label',`Selected population ${i+1}. ${traits}. Score ${score}. Use the arrow keys to change the starting point.`)
      }
    })
    if(paintThumbs)paintedAt=now
    element('.scores').classList.toggle('running',!!frame)
    if(done){
      const [a,b]=points
      message.textContent=Math.hypot(a.u-b.u,a.v-b.v)<.03?
        'The populations converged on a similar form. Change the weights to compare their paths.':
        'The walks ended at different forms. Compare their scores or change the weights and run again.'
    }else if(message.textContent!==hint) message.textContent=hint
    run.querySelector('span').textContent=playing?'Pause':done?'Replay':frame?'Resume':'Run selection'
    run.querySelector('path').setAttribute('d',playing?'M3 2h3v12H3ZM10 2h3v12h-3Z':'M3 2 13 8 3 14Z')
    run.disabled=!end
    step.disabled=playing||done
    redraw()
  }

  function pause(){
    playing=false
    cancelAnimationFrame(playJob)
  }

  function restart(position=0){
    pause()
    paths=starts.map(([x,y])=>climb(x,y,terrain))
    end=Math.max(...paths.map(p=>p.length-1))
    frame=Math.min(position,end)
    update()
  }

  function resize(){
    if(!overlay.clientWidth) return
    clearTimeout(refineJob)
    cancelAnimationFrame(drawJob)
    size=overlay.clientWidth
    width=overlay.width=Math.ceil(size*Math.max(1,devicePixelRatio))
    overlay.height=Math.ceil(width*ratio)
    drawSurface()
    redraw()
  }

  function recalculate(quick,position=0){
    const model=models[family]
    terrain=createTerrain(family,+slider.value/100,+spacing.value)
    let min=1,max=0
    const p={}
    for(let j=0;j<=120;j++)for(let i=0;i<=120;i++){
      terrain(i/120,j/120,p)
      min=Math.min(min,p.z)
      max=Math.max(max,p.z)
    }
    low=Math.max(0,Math.floor(10*min)/10)
    high=Math.min(1,Math.ceil(10*max)/10)
    const weights=[100-slider.value,+slider.value]
    slider.setAttribute('aria-valuetext',model.tasks.map((name,i)=>name+' '+weights[i]+'%').join(', '))
    slider.style.setProperty('--pos',slider.value+'%')
    spacing.style.setProperty('--pos',(spacing.value-12)/.30+'%')
    element('#space-control output').textContent=spacing.value
    root.querySelectorAll('.relief-endpoints span').forEach((el,i)=>{
      el.innerHTML=model.tasks[i]+' <b>'+weights[i]+'%</b>'
    })
    restart(position)
    clearTimeout(refineJob)
    cancelAnimationFrame(drawJob)
    if(!size) return
    drawJob=requestAnimationFrame(()=>drawSurface(quick))
    if(quick) refineJob=setTimeout(()=>drawSurface(),140)
  }
  toggle.forEach((button,i)=>{
    button.onclick=()=>{
      flat=!!i
      projection()
      toggle.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)))
      resize()
    }
  })
  element('.explain').onclick=()=>{
    pause()
    update()
    notes.showModal()
    notes.scrollTop=0
  }
  notes.querySelector('button').onclick=()=>notes.close()
  notes.onclick=e=>{if(e.target===notes)notes.close()}
  slider.addEventListener('input',()=>recalculate(true))
  spacing.addEventListener('input',()=>recalculate(true))
  element('.relief-reset').addEventListener('click',()=>{
    starts=initial(family)
    active=0
    slider.value=models[family].weight
    spacing.value=20
    recalculate(false)
  })
  run.addEventListener('click',()=>{
    if(playing){
      pause()
      update()
      return
    }
    if(frame===end) frame=0
    if(motion.matches){
      frame=end
      update()
      return
    }
    const start=performance.now()-frame*55
    playing=true
    update()
    function advance(now){
      if(!root.getClientRects().length){
        pause()
        update()
        return
      }
      const next=Math.min(end,Math.max(frame,Math.floor((now-start)/55)))
      if(next===end) pause()
      if(frame!==next){
        frame=next
        update()
      }
      if(playing) playJob=requestAnimationFrame(advance)
    }
    playJob=requestAnimationFrame(advance)
  })
  step.addEventListener('click',()=>{
    frame=Math.min(frame+1,end)
    update()
  })
  inspect.addEventListener('click',()=>{
    pause()
    update()
    window.inspectForm(family,selectedParams)
  })
  pop.forEach((p,i)=>p.addEventListener('click',()=>{
    active=i
    update()
  }))
  overlay.addEventListener('click',event=>{
    if(!zmap) return
    const rect=overlay.getBoundingClientRect()
    const w=surface.width
    const i=Math.floor((event.clientX-rect.left)*w/rect.width)
    const j=Math.floor((event.clientY-rect.top)*surface.height/rect.height)
    const v=zmap[j*w+i]
    if(!(v>=0)) return
    starts[active]=[clamp(((i+.5)/w-ox-xv*v)/xu),clamp(v)]
    restart()
  })
  overlay.addEventListener('keydown',e=>{
    const d=e.shiftKey ? .08 : .02
    const offset={ArrowRight:[d,0],ArrowLeft:[-d,0],ArrowUp:[0,d],ArrowDown:[0,-d]}[e.key]
    if(!offset) return
    e.preventDefault()
    starts[active]=starts[active].map((v,i)=>clamp(v+offset[i]))
    restart()
  })
  // Reuse the plot and its observer. Each family keeps its own experiment
  // so inspecting a form does not discard the paths that produced it.
  switchModel=next=>{
    if(notes.open)notes.close()
    if(starts)snapshots.set(family,{starts,active,frame,weight:slider.value,spacing:spacing.value})
    family=next
    const model=models[family]
    const saved=snapshots.get(family)
    starts=saved?.starts || initial(family)
    active=saved?.active ?? 0
    slider.value=saved?.weight ?? model.weight
    spacing.value=saved?.spacing ?? 20
    element('#space-control').hidden=family!=='bryo'
    element('.relief-intro').textContent=model.intro
    element('#method-name').textContent=model.title
    element('#task-note').innerHTML=model.note
    axesLabels=model.axes
    shown=[]
    recalculate(false,saved?.frame)
  }
  switchModel(family)
  new ResizeObserver(resize).observe(element('.relief-plot'))
}
})()
