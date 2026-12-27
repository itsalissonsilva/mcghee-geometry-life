(() => {
'use strict'

// Coordinates are normalized to each form map. These peaks illustrate
// selection, with no empirical fitness estimates assigned to a species.
const models = {
  shell: {
    intro:'A loose coil can make swimming costly. Change the habitat to see which shell shapes selection favors in this model.',
    shape:'shell shape',
    peaks:[[.25,.51],[.74,.59]],
    secondStart:.65
  },
  plant: {
    intro:'Spreading branches can intercept more light, while taller stems release spores higher. The peaks show which forms the habitat favors.',
    shape:'branching pattern',
    peaks:[[.23,.45],[.70,.62]],
    secondStart:.70
  },
  bryo: {
    intro:'Sparse colonies let food slip through, while crowded branches slow the current. The peaks show which forms the habitat favors.',
    shape:'colony form',
    peaks:[[.32,.47],[.77,.55]],
    secondStart:.72
  }
}

// Two Gaussian peaks trade height as the habitat changes. The lower
// ridges shift the drainage divide.
function createTerrain(h, family) {
  const [a,b] = models[family].peaks
  const fields = [
    [...a,0.16,0.19, 0.8-0.46*h,-0.13],
    [...b,0.137,0.19,0.34+0.46*h, 0.18],
    [0.51,0.52,0.29,0.25,0.16, 0.15],
    [0.33,0.14,0.22,0.16,0.05, -0.22],
    [0.81,0.83,0.18,0.14,0.045, 0.12]
  ].map(([x,y,w,d,amp,tilt])=>[x,y,1/(w*w),1/(d*d),amp,tilt])
  return function height(u,v,pt) {
    let z = 0.012, du = 0, dv = 0
    for (let i=0;i<fields.length;i++){
      const f=fields[i], x=f[0], y=f[1], ax=f[2], ay=f[3], amp=f[4], tilt=f[5]
      const dy=v-y, dx=u-x-tilt*dy
      const q=amp*Math.exp(-0.5*(ax*dx*dx+ay*dy*dy))
      z+=q
      du-=ax*dx*q
      dv+=(ax*dx*tilt-ay*dy)*q
    }
    pt.z=z
    pt.du=du
    pt.dv=dv
    return pt
  }
}

// Gradient ascent uses a short maximum step and slows near a summit.
function climb(u,v,terrain) {
  const path=[terrain(u,v,{u,v})]
  for(let i=0;i<180;i++) {
    const p=path[path.length-1]
    const k=0.012/Math.max(0.35,Math.hypot(p.du,p.dv))
    const a=clamp(u+k*p.du), b=clamp(v+k*p.dv)
    if(Math.hypot(a-u,b-v)<0.0002) break
    u=a
    v=b
    path.push(terrain(u,v,{u,v}))
  }
  return path
}

const ox=0.091, oy=0.451, xu=0.57, xv=0.268, yu=0.19, yv=-0.17, yz=0.382
const clamp=(value,min=0,max=1)=>Math.max(min,Math.min(max,value))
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
  const steps=Math.round(width*0.17)
  for(let i=0;i<width;i++) {
    const x=(i+0.5)/width-ox
    const front=Math.max((x-xu)/xv,0)
    const back=Math.min(x/xv,1)
    if(front>=back) continue
    const u0=(x-xv*front)/xu
    terrain(u0,front,a)
    let y0=oy+yu*u0+yv*front-yz*a.z
    let row=Math.floor(y0*width-0.5)
    const t0=oy+yu*u0+yv*front
    for(let j=row+1;j<t0*width;j++){
      const pos=4*(j*width+i)
      data[pos]=11; data[pos+1]=25; data[pos+2]=31; data[pos+3]=255
    }
    const n=Math.ceil((back-front)*steps)
    const dv=(back-front)/n
    for(let k=1;k<=n;k++){
      const v=front+dv*k, u=(x-xv*v)/xu
      terrain(u,v,b)
      const y=oy+yu*u+yv*v-yz*b.z
      for(;row+0.5>=y*width;row--) {
        const t=((row+0.5)/width-y)/(y0-y)
        const vp=v-dv*t,up=(x-xv*vp)/xu
        const z=b.z+t*(a.z-b.z)
        const du=b.du+t*(a.du-b.du),dvz=b.dv+t*(a.dv-b.dv)
        const pyu=yu-yz*du, pyv=yv-yz*dvz
        // Convert a pixel width to local parameter units so the same
        // engraved lines stay legible across steep and shallow slopes.
        const inv=1/(width*Math.max(0.001,xv*pyu-xu*pyv))
        const su=Math.sqrt(pyv*pyv+xv*xv)*inv,sv=Math.sqrt(pyu*pyu+xu*xu)*inv
        const dzx=du*pyv-dvz*pyu,dzy=xu*dvz-xv*du
        const sz=Math.sqrt(dzx*dzx+dzy*dzy)*inv
        const mesh=Math.max(gridLine(up,su,48,0.24*density),gridLine(vp,sv,38,0.24*density))
        const major=gridLine(z,sz,10,0.32*density)
        const minor=gridLine(z,sz,30,0.21*density)
        const light=clamp((0.82+0.36*du+0.085*dvz)/Math.sqrt(1+0.47*du*du+0.65*dvz*dvz))
        const rim=clamp(1-(xv*pyu-xu*pyv)*6)
        const heat=clamp((z-0.09)*1.39)
        const glow=0.41+0.59*light
        const warm=heat*heat*glow
        const line=glow*(major*122+minor*101+rim*53)
        const wire=mesh*glow*(1-heat*0.55)
        const grain=((i*3061+row*541+row*i*1729)%127-63)/19
        const idx=row*width+i
        zmap[idx]=vp
        data[4*idx]=8+light*19+warm*245+line+wire*(53+heat*42)+grain
        data[4*idx+1]=24+light*37+warm*118+line*0.83+wire*95+grain
        data[4*idx+2]=29+light*38+warm*48+line*0.55+wire*98+grain
        data[4*idx+3]=255
      }
      y0=y; a.z=b.z; a.du=b.du; a.dv=b.dv
    }
  }
}

const project=(u,v,z=0)=>[ox+xu*u+xv*v, oy+yu*u+yv*v-yz*z]
const ratio=.742
const colors=['#ffcb98','#7ee6db']
const initial=family=>[[.13,.13],[models[family].secondStart,.135]]

let switchModel
window.initLandscape = function initLandscape(family='shell'){
  if (switchModel) return switchModel(family)
  const root=document.getElementById('landscape')
  root.innerHTML=`
    <div class="relief-copy">
      <div class="family-slot"></div>
      <h2>Adaptive <em>landscapes</em></h2>
      <p class="relief-intro"></p>
    </div>
    <div class="relief-controls">
      <div class="relief-row">
        <label for="habitat">Environment</label>
        <button class="relief-reset" type="button" aria-label="Reset landscape">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6">
            <path d="M3 4v6h6M3.5 10a8.5 8.5 0 1 1 2 8"/>
          </svg>Reset
        </button>
      </div>
      <input id="habitat" type="range" min="0" max="100" value="30">
      <div class="relief-row relief-endpoints"><span>Habitat A</span><span>Habitat B</span></div>
      <div class="relief-readout" role="group" aria-label="Choose a population to move">
        <button type="button" class="relief-pop" aria-pressed="true">
          <span>1</span><canvas width="82" height="82" aria-hidden="true"></canvas>
          <span>Fitness<strong>0.00</strong></span>
        </button>
        <button type="button" class="relief-pop" aria-pressed="false">
          <span>2</span><canvas width="82" height="82" aria-hidden="true"></canvas>
          <span>Fitness<strong>0.00</strong></span>
        </button>
      </div>
      <div class="relief-actions">
        <button type="button" class="relief-run">Run selection</button>
        <button type="button" class="relief-step">Step</button>
        <button type="button" class="relief-inspect">Inspect form</button>
      </div>
      <p class="relief-outcome" role="status">Each step moves both populations toward higher fitness. Change the environment and run again to compare their paths.</p>
    </div>
    <figure class="relief-figure">
      <div class="relief-plot">
        <canvas aria-hidden="true"></canvas>
        <canvas tabindex="0" role="application" aria-label="Two fitness peaks. Use the arrow keys to move the selected population." aria-describedby="relief-help"></canvas>
      </div>
      <figcaption class="relief-traits"></figcaption>
      <p id="relief-help">Choose a population, then click the surface to set its starting point.</p>
      <p class="relief-caveat">The fitness values in this model are hypothetical.</p>
    </figure>
  `
  const element=selector=>root.querySelector(selector)
  const [surface,overlay]=root.querySelectorAll('.relief-plot canvas')
  const [base,ctx]=[surface,overlay].map(c=>c.getContext('2d'))
  const slider=element('#habitat')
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
    const labelSize=compact?12:14
    const typeface=getComputedStyle(root).fontFamily
    ctx.save()
    ctx.lineWidth=1
    ctx.strokeStyle='#82aaaf88'
    ctx.textAlign='center'
    ctx.fillStyle='#bbc9ca'
    const origin=at(0,0,0), corner=at(1,0,0)
    const axes=[
      [origin,corner,axesLabels[0]],
      [corner,at(1,1,0),axesLabels[1]],
      [origin,at(0,0,1),'Relative fitness']
    ]
    axes.forEach(([a,b,label],idx)=>{
      const length=Math.hypot(b[0]-a[0],b[1]-a[1])
      const side=idx===2?-1:1
      ctx.save()
      ctx.translate(...a)
      ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0]))
      line([0,0],[length,0])
      const n=idx===2?10:12
      for(let i=0;i<=n;i++){
        const t=i*length/n
        line([t,0],[t,side*(i%(n/2)?3:6)])
      }
      ctx.font=labelSize+'px '+typeface
      ctx.fillText(label,length/2,side*(compact?14:21)+4,length+16)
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
      ctx.strokeStyle='#071317aa'
      ctx.stroke()
      ctx.strokeStyle=colors[index]
      ctx.lineWidth=2
      ctx.stroke()
      dot(...start,4,'#091118',colors[index],1.8)
      ctx.restore()
    })

    const r=compact?10:12
    const close=Math.hypot(heads[0][0]-heads[1][0],heads[0][1]-heads[1][1])<r*2.8
    heads.forEach(([x,y],i)=>{
      ctx.save()
      const color=colors[i]
      if(close){
        const side=(heads[0][0]<=heads[1][0]?1:-1)*(i===0?-1:1)
        const newX=clamp(x+side*1.45*r,r+5,size-r-5)
        const newY=y+(y<r*3.6?2:-2)*r
        ctx.strokeStyle='#0d191f'
        ctx.lineWidth=2
        line([x,y],[newX,newY])
        dot(x,y,3,color,'#0d191f',1)
        x=newX
        y=newY
      }
      ctx.shadowColor='#040b11'
      ctx.shadowBlur=8
      dot(x,y,r,color,'#081217',1.6)
      ctx.shadowBlur=0
      if(active===i){
        ctx.lineWidth=1.5
        ctx.strokeStyle=color
        ctx.beginPath()
        ctx.arc(x,y,r+3,0,2*Math.PI)
        ctx.stroke()
      }
      ctx.textAlign='center'
      ctx.textBaseline='middle'
      ctx.font='600 '+labelSize+'px '+typeface
      ctx.fillStyle='#0a1015'
      ctx.fillText(String(i+1),x,y+.5)
      ctx.restore()
    })
  }

  function update(){
    const done=frame===end
    const points=paths.map(p=>p[Math.min(frame,p.length-1)])
    // Rendering a dense colony can take longer than advancing one step.
    // Always refresh both models on pause and on arrival at a peak.
    const now=performance.now()
    const paintThumbs=!playing || done || now-paintedAt>=145
    points.forEach((p,i)=>{
      const params=Bio.at(family,p.u,p.v)
      const traits=Bio.describe(family,params)
      const score=p.z.toFixed(2)
      pop[i].querySelector('strong').textContent=score
      pop[i].setAttribute('aria-pressed',String(active===i))
      pop[i].setAttribute('aria-label',`Population ${i+1}. Fitness ${score}. ${traits}`)
      pop[i].title=traits
      if(paintThumbs && shown[i]!==traits){
        Bio.thumbnail(thumbnails[i],family,params)
        shown[i]=traits
      }
      if(active===i){
        selectedParams=params
        summary.textContent=traits
        summary.style.color=colors[i]
        inspect.title='Inspect population '+(i+1)+' in the explorer'
        overlay.setAttribute('aria-label',`Selected population ${i+1}. ${traits}. Use the arrow keys to move the selected population.`)
      }
    })
    if(paintThumbs)paintedAt=now
    if(done){
      const [a,b]=points
      if(Math.hypot(a.u-b.u,a.v-b.v)<.03){
        message.textContent=Math.hypot(starts[0][0]-starts[1][0], starts[0][1]-starts[1][1])<.015
          ? 'Both populations started on the same spot and reached the same peak. Move one starting point to compare different paths.'
          : `Both populations reached the same peak from different starting points. They converged on a similar ${models[family].shape}.`
      }else{
        message.textContent=Math.abs(a.z-b.z)<.02
          ? `The populations reached separate peaks with similar fitness. Each peak represents a different ${models[family].shape}.`
          : 'The populations reached different peaks. To reach the higher one, the population on the lower peak would first have to move downhill.'
      }
    }else if(message.textContent!==hint) message.textContent=hint
    run.textContent=playing?'Pause':done?'Replay':frame?'Resume':'Run selection'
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

  function habitat(quick,position=0){
    terrain=createTerrain(Number(slider.value)/100,family)
    slider.setAttribute('aria-valuetext',`${100-slider.value}% Habitat A, ${slider.value}% Habitat B`)
    restart(position)
    clearTimeout(refineJob)
    cancelAnimationFrame(drawJob)
    if(!size) return
    drawJob=requestAnimationFrame(()=>drawSurface(quick))
    if(quick) refineJob=setTimeout(()=>drawSurface(),130)
  }
  slider.addEventListener('input',()=>habitat(true))
  element('.relief-reset').addEventListener('click',()=>{
    starts=initial(family)
    active=0
    slider.value='30'
    habitat(false)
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
    starts[active]=[clamp(((i+.5)/w-ox-xv*v)/xu),v]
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
    if(starts)snapshots.set(family,{starts,active,frame,habitat:slider.value})
    family=next
    const saved=snapshots.get(family)
    starts=saved?.starts || initial(family)
    active=saved?.active ?? 0
    slider.value=saved?.habitat ?? '30'
    element('.relief-intro').textContent=models[family].intro
    axesLabels=Bio.axisNames(family)
    shown=[]
    habitat(false,saved?.frame)
  }
  switchModel(family)
  new ResizeObserver(resize).observe(element('.relief-plot'))
}
})()
