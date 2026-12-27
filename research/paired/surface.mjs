// Orthographic software renderer. Both the gallery and inspector use the same
// envelopes and framing so that browsing a cluster preserves the chosen view.
const {sin,cos,min,max,abs,sqrt,floor,ceil,round,exp}=Math
const clamp=(x,a,b)=>max(a,min(b,x))
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const world=[[1,0,0],[0,1,0],[0,0,1]]
function rotate(frame,yaw,pitch){
  const [x,y,z]=frame,c=cos(yaw),s=sin(yaw),a=cos(pitch),b=sin(pitch)
  const d=z.map((v,i)=>v*c-x[i]*s)
  return [x.map((v,i)=>v*c+z[i]*s),y.map((v,i)=>v*a-d[i]*b),d.map((v,i)=>v*a+y[i]*b)]
}
export function autoFrame(nodes){
  // Prefer views that spread the growth in two directions. No reference
  // geometry or cluster membership enters the choice of projection.
  let frame=world,best=-1
  for(const [yaw,pitch] of [[.19,.14],[1.35,.12],[.15,1.4],[.87,-.72],[-.65,.75]]){
    const candidate=rotate(world,yaw,pitch)
    let xx=0,yy=0,xy=0,mx=0,my=0,n=0
    for(const {p} of nodes){
      const x=dot(p,candidate[0])-mx,y=dot(p,candidate[1])-my
      n++
      xx+=x*x*(n-1)/n
      yy+=y*y*(n-1)/n
      xy+=x*y*(n-1)/n
      mx+=x/n
      my+=y/n
    }
    const area=xx*yy-xy*xy+.02*(xx+yy)**2
    if(area>best){frame=candidate;best=area}
  }
  return frame
}
function project(nodes,frame,width,height,zoom){
  let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity
  const sites=nodes.map(({p,r,parent,t=0})=>{
    const x=dot(p,frame[0]),y=-dot(p,frame[1]),z=dot(p,frame[2])
    x0=min(x0,x-r);x1=max(x1,x+r)
    y0=min(y0,y-r);y1=max(y1,y+r)
    z0=min(z0,z-r);z1=max(z1,z+r)
    return {x,y,z,r,parent,t}
  })
  const scale=.9*zoom*min(width/max(1e-10,x1-x0),height/max(1e-10,y1-y0))
  for(const p of sites){
    p.x=.5*(width-1)+scale*(p.x-.5*(x0+x1))
    p.y=.5*(height-1)+scale*(p.y-.5*(y0+y1))
    p.z=scale*(p.z-.5*(z0+z1))
    p.r=max(.68,p.r*scale)
  }
  return {sites,span:max(1,(z1-z0)*scale)}
}

// Intersect each ray with the convex envelope of the two endpoint spheres.
// At an interior tangency the center parameter t maximizes the front z
// along the swept spheres. Beyond the tangencies the caps are spherical.
function sweep(a,b,w,h,buf,blend){
  const {z,nx,ny,nz}=buf
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,r=a.r,dr=b.r-r
  const c=dx*dx+dy*dy-dr*dr,d=c+dz*dz,tilt=d>0?dz/sqrt(d):0
  const left=max(0,ceil(min(a.x-r,b.x-b.r))),right=min(w-1,floor(max(a.x+r,b.x+b.r)))
  const top=max(0,ceil(min(a.y-r,b.y-b.r))),bottom=min(h-1,floor(max(a.y+r,b.y+b.r)))
  for(let y=top;y<=bottom;y++){
    const v=y-a.y
    for(let x=left,i=y*w+left;x<=right;x++,i++){
      const u=x-a.x,B=u*dx+v*dy+r*dr,C=r*r-u*u-v*v
      let t
      if(d<=0)t=dr>0?1:0
      else if(c<=1e-9){
        // One projected circle can contain the other even when neither
        // sphere encloses its neighbor in space. Check both caps as well
        // as any interior maximum when the radius and depth slopes oppose.
        const tip=C+2*B-c,disc=B*B+c*C
        const z0=C>=0?sqrt(C):-Infinity,z1=tip>=0?dz+sqrt(tip):-Infinity
        t=z1>z0?1:0
        if(disc>=0){
          const k=abs(c)<1e-9
            ? (B*dz<0?(B*B/(dz*dz)-C)/(2*B):-1)
            : (B+tilt*sqrt(disc))/c
          if(k>0&&k<1&&k*dz+sqrt(C+k*(2*B-k*c))>max(z0,z1))t=k
        }
      }else{
        const disc=B*B+c*C
        if(disc<0)continue
        t=(B+tilt*sqrt(disc))/c
      }
      t=clamp(t,0,1)
      const sx=u-t*dx,sy=v-t*dy,radius=r+t*dr,f=radius*radius-sx*sx-sy*sy
      if(f<0)continue
      const sz=sqrt(f),depth=a.z+t*dz+sz,gap=depth-z[i]
      // Compact smooth maximum of the front-facing fields. Interpolate
      // gradients near intersections without widening outlines or bridging
      // empty pixels. No link can fill space between disjoint envelopes.
      const width=blend*min(radius,buf.radius[i])
      if(gap<=-width)continue
      if(gap>=width){
        z[i]=depth
        nx[i]=sx/radius
        ny[i]=sy/radius
        nz[i]=sz/radius
        buf.radius[i]=radius
      }else{
        const q=.5+.5*gap/width,p=1-q
        z[i]=max(z[i],depth)
        nx[i]=nx[i]*p+q*sx/radius
        ny[i]=ny[i]*p+q*sy/radius
        nz[i]=nz[i]*p+q*sz/radius
        buf.radius[i]=p*buf.radius[i]+q*radius
      }
    }
  }
}
function shade(buf,w,h,span,quality){
  const {z,nx,ny,nz,image}=buf,rgba=image.data
  const offsets=[],scales=[],margins=[]
  if(quality!==0)for(const size of quality===2?[.009,.026,.073]:[.015,.056]){
    const r=max(2,min(w,h)*size)
    for(let j=0;j<4;j++){
      const theta= Math.PI*j/4+10*size
      const x=round(r*cos(theta)),y=round(r*sin(theta))
      offsets.push(x+w*y)
      scales.push(1/r)
      margins.push(abs(x))
    }
  }
  let noise=19260817
  for(let i=0;i<z.length;i++){
    const d=z[i]
    if(d===-Infinity)continue
    const inv=1/max(1e-6,sqrt(nx[i]**2+ny[i]**2+nz[i]**2))
    const x=nx[i]*inv,y=ny[i]*inv,v=nz[i]*inv
    // Diffuse key, broad softbox, grazing reflection and depth cue.
    const key=max(0,.62*v-.42*x-.66*y)
    let gloss=max(0,.89*v-.21*x-.4*y)
    gloss*=gloss;gloss*=gloss;gloss*=gloss;gloss*=gloss
    const fill=max(0,.83*x+.4*y+.37*v),rim=1-v,near=clamp(.5+d/span,0,1)
    let tone=(61+144*key+57*gloss+63*fill*fill*fill+48*rim*rim*rim)*(.72+.31*near)
    let shadow=0
    const col=i%w
    for(let j=0;j<offsets.length;j++){
      const offset=offsets[j],scale=scales[j],margin=margins[j]
      if(col<margin||col>=w-margin||i<offset||i+offset>=z.length)continue
      const l=(z[i-offset]-d)*scale,r=(z[i+offset]-d)*scale
      shadow+=clamp(max(l,r)+max(-1,min(l,r))-.12,0,1)
    }
    noise^=noise<<13;noise^=noise>>>17;noise^=noise<<5
    tone=tone*max(.4,1-.074*shadow)+noise*2e-9
    const k=4*i
    rgba[k]=rgba[k+1]=rgba[k+2]=tone
    rgba[k+3]=255
  }
}
function skeleton(ctx,sites,links,time,span,ratio){
  ctx.lineCap='round'
  function line(a,b){
    ctx.beginPath()
    ctx.moveTo(a.x,a.y)
    ctx.lineTo(b.x,b.y)
    ctx.stroke()
  }
  ctx.strokeStyle='#999'
  ctx.lineWidth=.95*ratio
  ctx.setLineDash([3*ratio,3*ratio])
  for(const [i,j] of links)if(max(sites[i].t,sites[j].t)<=time)line(sites[i],sites[j])
  ctx.setLineDash([])
  const visible=sites.filter(a=>a.t<=time).sort((a,b)=>a.z-b.z)
  ctx.lineWidth=1.65*ratio
  for(const a of visible)if(a.parent>=0){
    const light=round(65+55*a.z/span)
    ctx.strokeStyle='hsl(0 0% '+light+'%)'
    line(sites[a.parent],a)
  }
  ctx.lineWidth=ratio
  ctx.strokeStyle='#111'
  for(const a of visible){
    ctx.fillStyle=a.parent<0?'#fff':'#ddd'
    ctx.beginPath()
    ctx.arc(a.x,a.y,(a.parent<0?4.5:clamp(a.r/ratio*.18,2,3.6))*ratio,0,2*Math.PI)
    ctx.fill()
    ctx.stroke()
  }
}
function contained(a,b){
  const r=b.r-a.r
  return r>=0&&(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2<=r*r
}
function envelopes(sites,limit){
  // A convex volume that contains both endpoint balls also contains their
  // entire sweep. Skip hidden segments, especially in densely fused forms.
  const biggest=sites.filter(p=>p.t<=limit).sort((a,b)=>b.r-a.r).slice(0,12)
  const edges=[]
  for(const b of sites){
    if(b.t>limit)continue
    let a=sites[b.parent]
    if(a&&contained(b,a))continue
    if(!a||contained(a,b))a=b
    if(biggest.some(p=>p.r>max(a.r,b.r)&&contained(a,p)&&contained(b,p)))continue
    edges.push([a,b])
  }
  return edges
}
function paint(canvas,trace,frame,zoom,time,wire,quality,buf={}){
  const {nodes,links=[]}=trace,width=canvas.clientWidth,height=canvas.clientHeight
  if(!width||!height)return
  const ctx=canvas.getContext('2d')
  let ratio=min([.8,1.7,1.8][quality],[375,255,1024][quality]/max(width,height))
  const limit=time+1e-8
  if(nodes.length>8&&!wire){
    const {sites}=project(nodes,frame,width,height,zoom)
    let cost=0
    for(const [a,b] of envelopes(sites,limit)){
      const dia=2*max(a.r,b.r)
      cost+=min(width,abs(b.x-a.x)+dia)*min(height,abs(b.y-a.y)+dia)
    }
    const budget=[400000,350000,3200000][quality]
    ratio=min(ratio,max([.35,.85,1][quality],sqrt(budget/max(1,cost))))
  }
  const w=max(1,round(width*ratio)),h=max(1,round(height*ratio))
  if(w!==canvas.width)canvas.width=w
  if(h!==canvas.height)canvas.height=h
  ctx.clearRect(0,0,w,h)
  if(!nodes.length)return
  const {sites,span}=project(nodes,frame,w,h,zoom)
  if(wire)return skeleton(ctx,sites,links,limit,span,ratio)
  if(buf.image?.width!==w||buf.image.height!==h){
    buf.image=ctx.createImageData(w,h)
    for(const key of ['z','nx','ny','nz','radius'])buf[key]=new Float32Array(w*h)
  }else buf.image.data.fill(0)
  buf.z.fill(-Infinity)
  for(const [a,b] of envelopes(sites,limit))sweep(a,b,w,h,buf,.24)
  shade(buf,w,h,span,quality)
  ctx.putImageData(buf.image,0,0)
}
export function thumbnail(canvas,trace,basis=null){
  paint(canvas,trace,basis||autoFrame(trace.nodes),1,1,false,1)
}
export function viewer(canvas,options={}){
  let trace={nodes:[]},basis=world,yaw=0,pitch=0,zoom=1,time=1,wire=options.mode==='skeleton'
  let pending=0,refine=0,drag=null,quality=2
  const events=new AbortController(),buf={}
  const on=(event,fn,opts={})=>canvas.addEventListener(event,fn,{...opts,signal:events.signal})
  function draw(){
    pending=0
    paint(canvas,trace,rotate(basis,yaw,pitch),zoom,time,wire,quality,buf)
  }
  function schedule(moving=false){
    clearTimeout(refine)
    quality=moving?0:2
    if(!pending)pending=requestAnimationFrame(draw)
    if(moving)refine=setTimeout(()=>schedule(),140)
  }
  function reset(){yaw=pitch=0;zoom=1;drag=null;canvas.style.cursor='grab';schedule()}
  if(!canvas.hasAttribute('tabindex'))canvas.tabIndex=0
  canvas.style.touchAction='none'
  canvas.style.cursor='grab'
  on('pointerdown',e=>{
    if(drag||e.button!==0)return
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor='grabbing'
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch}
  })
  on('pointermove',e=>{
    if(e.pointerId!==drag?.id)return
    const scale=Math.PI/max(160,min(canvas.clientWidth,canvas.clientHeight))
    yaw=drag.yaw+(e.clientX-drag.x)*scale
    pitch=drag.pitch+(e.clientY-drag.y)*scale
    schedule(true)
  })
  for(const event of ['pointerup','pointercancel','lostpointercapture'])on(event,e=>{
    if(e.pointerId!==drag?.id)return
    canvas.style.cursor='grab'
    drag=null
    schedule()
  })
  on('wheel',e=>{
    if(e.ctrlKey||document.activeElement!==canvas)return
    e.preventDefault()
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1)
    zoom=clamp(zoom*exp(-.0018*delta),.4,5)
    schedule(true)
  },{passive:false})
  on('keydown',e=>{
    if(e.altKey||e.metaKey||e.ctrlKey)return
    switch(e.key){
      case 'ArrowLeft':yaw-=.15;break
      case 'ArrowRight':yaw+=.15;break
      case 'ArrowUp':pitch-=.15;break
      case 'ArrowDown':pitch+=.15;break
      case '+':case '=':zoom=min(5,zoom*1.2);break
      case '-':zoom=max(.4,zoom/1.2);break
      case 'Home':case '0':reset();break
      default:return
    }
    e.preventDefault()
    schedule(true)
  })
  on('dblclick',reset)
  const observer=new ResizeObserver(()=>schedule())
  observer.observe(canvas)
  return {
    set(next,frame=null){
      trace=next
      basis=frame||autoFrame(trace.nodes)
      time=1
      reset()
    },
    mode(name){wire=name==='skeleton';schedule()},
    progress(t){time=clamp(t,0,1);schedule(time<1)},
    reset,
    destroy(){
      events.abort()
      observer.disconnect()
      clearTimeout(refine)
      cancelAnimationFrame(pending)
      canvas.style.cursor=canvas.style.touchAction=''
    }
  }
}
