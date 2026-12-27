// Both inputs use the same projection and materials. Geometry comes only
// from the segment endpoints, radii and ordered aperture frames.
window.growthView = function growthView(canvas) {
  const {sin, cos, abs, hypot, sqrt, min, max, ceil, floor, exp, PI} = Math
  const clamp = (x,lo,hi) => min(hi,max(lo,x))
  const ctx = canvas.getContext('2d'), events = new AbortController()
  const on = (name,fn,options={}) => canvas.addEventListener(name,fn,{...options,signal:events.signal})
  const empty = {edges:[],rings:[]}
  let specimen = empty, sample = empty, style = 'model', time = 1
  let yaw, pitch, zoom, drag, frame = 0, refine = 0, coarse = false
  let image, depth, ghost

  // Rendering during a drag or playback uses the same intersections on
  // a smaller buffer. Repaint the resting view at print-like resolution.
  function schedule(moving=false) {
    clearTimeout(refine)
    coarse = moving
    if (!frame) frame = requestAnimationFrame(draw)
    if (moving) refine = setTimeout(()=>schedule(),120)
  }
  function reset() {
    yaw = .32
    pitch = .26
    zoom = 1
    schedule()
  }
  function set(model,reference,mode='model',keep=false) {
    specimen = model || empty
    sample = reference || empty
    style = mode
    time = 1
    if (keep) schedule()
    else reset()
  }
  function draw() {
    frame = 0
    const width = canvas.clientWidth, height = canvas.clientHeight
    if (!width || !height) return
    const sy = sin(yaw), cy = cos(yaw), sp = sin(pitch), cp = cos(pitch)
    function rotate([x,y,z]) {
      const a = cy*x+sy*z, b = cy*z-sy*x
      return [a,sp*b-cp*y,sp*y+cp*b]
    }

    // Include every stage of both models when fitting the camera, even if
    // only a fraction of one is currently displayed. An ellipse's projected
    // extent along an axis is the norm of its two components on that axis.
    const low = [Infinity,Infinity,Infinity], high = low.map(x=>-x)
    function bound(p,r) {
      for(let k=0;k<3;k++) {
        low[k] = min(low[k],p[k]-r[k])
        high[k] = max(high[k],p[k]+r[k])
      }
    }
    function projected({edges=[],rings=[]}) {
      const segments = [], sections = []
      for(const [p,q,r,s,t=1] of edges) {
        const a = rotate(p), b = rotate(q)
        bound(a,[r,r,r])
        bound(b,[s,s,s])
        if(t <= time+1e-8) segments.push([a,b,r,s])
      }
      for(const [p,u,v,t=1] of rings) {
        const c = rotate(p), a = rotate(u), b = rotate(v)
        bound(c,a.map((x,k)=>hypot(x,b[k])))
        if(t <= time+1e-8) sections.push([...c,...a,...b])
      }
      return {segments,sections}
    }
    const model = projected(specimen), reference = projected(sample)
    if(!Number.isFinite(low[0])) {ctx.clearRect(0,0,canvas.width,canvas.height);return}
    let ratio = coarse ? min(.95,540/max(width,height)) :
      min(clamp(window.devicePixelRatio*1.4,2,3),1660/max(width,height))
    // Dense generated forms may overlap the same pixels thousands of times.
    // Adjust raster resolution without dropping or modifying any segments.
    if(canvas.dataset.budget && model.segments.length>24){
      const scale=.895*zoom*min(width/max(1e-10,high[0]-low[0]),height/max(1e-10,high[1]-low[1]))
      let cost=0
      for(const [a,b,r,s] of model.segments){
        const diam=2*max(r,s)
        cost+=min(width,scale*(diam+abs(a[0]-b[0])))*min(height,scale*(diam+abs(a[1]-b[1])))
      }
      ratio=min(ratio,sqrt(Number(canvas.dataset.budget)*(coarse?.2:1)/max(1,cost)))
    }
    const w = max(1,Math.round(width*ratio)), h = max(1,Math.round(height*ratio))
    if (!image || image.width !== w || image.height !== h) {
      canvas.width = w
      canvas.height = h
      image = ctx.createImageData(w,h)
      depth = new Float32Array(w*h)
      ghost = null
    }
    const rgba = image.data, overlay = style==='overlay'
    rgba.fill(0)
    const unit = .895*zoom*min(w/max(1e-10,high[0]-low[0]),h/max(1e-10,high[1]-low[1]))
    const offset = [w/2,h/2,0].map((v,k)=>v-.5*(low[k]+high[k])*unit)
    const span = max((high[2]-low[2])*unit,min(w,h)*.35)
    let z = depth, tracing = false

    function light(nx,ny,nz,d) {
      const key = max(0,-.53*nx-.71*ny+.48*nz)
      const softbox = max(0,-.27*nx-.4*ny+.876*nz)
      const fill = max(0,.89*nx+.34*ny+.286*nz)
      const rim = 1-nz, near = clamp(.5+d/span,0,1)
      return (64+145*key+74*softbox**20+57*fill**3+53*rim**3)*(.71+.36*near)
    }
    // Maximize the front intersection of a ray with all spheres swept
    // between the endpoints. End clamping produces smooth hemispherical
    // tips without inserting extra markers at forks or joints.
    function tube([a,b,r,s]) {
      const x0 = a[0]*unit+offset[0], y0 = a[1]*unit+offset[1], z0 = a[2]*unit+offset[2]
      const dx = (b[0]-a[0])*unit, dy = (b[1]-a[1])*unit, dz = (b[2]-a[2])*unit
      const radius = r*unit, tip = s*unit, dr = tip-radius
      const left = max(0,ceil(x0+min(-radius,dx-tip))), right = min(w-1,floor(x0+max(radius,dx+tip)))
      const top = max(0,ceil(y0+min(-radius,dy-tip))), bottom = min(h-1,floor(y0+max(radius,dy+tip)))
      const A = dx*dx+dy*dy-dr*dr, norm = A+dz*dz
      const tilt = norm>0 ? dz/sqrt(norm) : 0
      for(let y=top;y<=bottom;y++) {
        const v = y-y0
        for(let x=left;x<=right;x++) {
          const u = x-x0, B = u*dx+v*dy+radius*dr, C = radius*radius-u*u-v*v
          const disc = B*B+A*C
          let t
          if(norm <= 0) t = dr>0 ? 1 : 0
          else if(abs(A)<1e-9) t = B*dz<0 ? (B*B/(dz*dz)-C)/(2*B) : (B>0?1:0)
          else {
            if(disc<0)continue
            t = (B+tilt*sqrt(disc))/A
          }
          t = clamp(t,0,1)
          const nx = u-dx*t, ny = v-dy*t, rad = radius+t*dr
          const f = rad*rad-nx*nx-ny*ny
          if(f<0||rad<=0)continue
          const nz = sqrt(f), d = z0+t*dz+nz, i = y*w+x
          if(d<=z[i])continue
          z[i] = d
          if(tracing)continue
          const roughness = coarse ? 1 : .995+.026*sin(13*(nx-ny)/rad+3*t)
          rgba[4*i] = min(255,light(nx/rad,ny/rad,nz/rad,d)*roughness)
        }
      }
    }

    // The loft is open at its advancing lip. Central differences along
    // the sweep and analytic tangents around each ellipse give its normals.
    function loft(frames) {
      if(frames.length < 2)return
      const sides = coarse?36:100
      const last = frames.length-1
      const around = Array.from({length:sides},(_,i)=>[cos(i*2*PI/sides),sin(i*2*PI/sides)])
      const steps = coarse ? 1 : clamp(ceil(220/last),1,5)
      function curve(s) {
        const i = floor(s), f = s-i
        if(!f)return frames[i]
        const a=frames[max(0,i-1)], b=frames[i], c=frames[i+1], d=frames[min(i+2,last)]
        return b.map((v,k)=>v+.5*f*(c[k]-a[k]+f*(2*a[k]-5*v+4*c[k]-d[k]+f*(3*(v-c[k])+d[k]-a[k]))))
      }
      function slice(index) {
        const s = index/steps, p = curve(s)
        const prev = curve(max(0,s-1/steps)), next = curve(min(last,s+1/steps))
        const delta = next.map((x,k)=>x-prev[k])
        const circumference = hypot(...p.slice(3,6))*unit
        return around.map(([c,v])=>{
          const rx = c*p[3]+v*p[6], ry = c*p[4]+v*p[7], rz = c*p[5]+v*p[8]
          const tx = c*p[6]-v*p[3], ty = c*p[7]-v*p[4], tz = c*p[8]-v*p[5]
          const dx = delta[0]+delta[3]*c+delta[6]*v
          const dy = delta[1]+delta[4]*c+delta[7]*v
          const dz = delta[2]+delta[5]*c+delta[8]*v
          const nx = ty*dz-tz*dy, ny = tz*dx-tx*dz, nz = tx*dy-ty*dx
          const factor = (nx*rx+ny*ry+nz*rz < 0 ? -1 : 1)/max(1e-16,sqrt(nx*nx+ny*ny+nz*nz))
          return {x:offset[0]+unit*(p[0]+rx),y:offset[1]+unit*(p[1]+ry),z:offset[2]+unit*(p[2]+rz),
            nx:nx*factor,ny:ny*factor,nz:nz*factor,s,r:circumference}
        })
      }

      function triangle(a,b,c) {
        const ux=b.x-a.x,uy=b.y-a.y,vx=c.x-a.x,vy=c.y-a.y
        const det=ux*vy-uy*vx
        if(abs(det)<1e-7)return
        const xmin=max(0,ceil(min(a.x,b.x,c.x))),xmax=min(w-1,floor(max(a.x,b.x,c.x)))
        const ymin=max(0,ceil(min(a.y,b.y,c.y))),ymax=min(h-1,floor(max(a.y,b.y,c.y)))
        const ix=vy/det,iy=-vx/det,jx=-uy/det,jy=ux/det
        const sx=ix*(b.s-a.s)+jx*(c.s-a.s),sy=iy*(b.s-a.s)+jy*(c.s-a.s)
        const ds=max(1e-7,sqrt(sx*sx+sy*sy))
        const fade=clamp((1/ds-1.5)/6,0,1)
        const side=(-.53*sx-.71*sy)/ds
        for(let y=ymin;y<=ymax;y++) {
          let u=ix*(xmin-a.x)+iy*(y-a.y),v=jx*(xmin-a.x)+jy*(y-a.y)
          for(let x=xmin,k=y*w+x;x<=xmax;x++,k++,u+=ix,v+=jx) {
            const alpha=1-u-v
            if(min(u,v,alpha)<-1e-6)continue
            const d=alpha*a.z+u*b.z+v*c.z
            if(d<=z[k])continue
            z[k]=d
            if(tracing)continue
            const nx=alpha*a.nx+u*b.nx+v*c.nx,ny=alpha*a.ny+u*b.ny+v*c.ny,nz=alpha*a.nz+u*b.nz+v*c.nz
            const inv=1/max(.00001,sqrt(nx*nx+ny*ny+nz*nz))
            const growth=alpha*a.s+u*b.s+v*c.s, gap=(last-growth)/ds
            const rim=clamp(1-gap/max(1.4*ratio,.019*a.r),0,1)
            let tone
            if(nz<0) {
              const depthFade=exp(-2.6*gap/max(2,a.r))
              tone=14+(30+max(0,.53*nx+.71*ny-.36*nz)*95)*depthFade
            } else {
              const phase=growth*2*PI
              // A small relief in the lighting marks successive increments
              // without changing their coordinates or the measured surface.
              const relief=fade*(.066*cos(phase)+side*(.15*sin(phase)+.04*sin(2*phase)))
              tone=light(nx*inv,ny*inv,nz*inv,d)*(.995+relief)
              if(!coarse)tone+=clamp((1/ds-7)/20,0,1)*6*sin(phase*4+.7*ny)
            }
            rgba[4*k]=tone+(253-tone)*rim
          }
        }
      }
      let start=slice(0)
      for(let i=1;i<=steps*last;i++) {
        const end=slice(i)
        for(let j=0;j<sides;j++) {
          const k=(j+1)%sides
          triangle(start[j],start[k],end[j])
          triangle(start[k],end[k],end[j])
        }
        start=end
      }
    }

    function paint(shape) {
      z.fill(-Infinity)
      for(const edge of shape.segments)tube(edge)
      loft(shape.sections)
    }
    paint(style==='reference'?reference:model)
    if(overlay) {
      tracing=true
      ghost ??= new Float32Array(w*h)
      z=ghost
      paint(reference)
    }
    // Paired samples on opposite sides of each point detect creases
    // while canceling ordinary slopes. Keep the background transparent.
    const taps=[]
    if(!coarse)for(const radius of [.007,.024,.064]){
      const r=max(2,min(w,h)*radius)
      for(let j=0;j<5;j++){
        const a=j*PI/5+radius*40
        taps.push([Math.round(r*cos(a))+w*Math.round(r*sin(a)),1/r])
      }
    }
    const margin=ceil(min(w,h)*.064)
    const step=max(1,Math.round(.85*ratio))
    let seed=8181
    for(let i=0;i<w*h;i++) {
      const d=depth[i], seen=d!==-Infinity
      const ref=overlay&&ghost[i]!==-Infinity
      if(!seen&&!ref)continue
      const x=i%w, y=floor(i/w)
      let tone=0,opacity=255
      if(seen) {
        let shadow=0
        if(!coarse&&x>margin&&x<w-margin) {
          for (let j=0;j<taps.length;j++){
            const [off,scale]=taps[j]
            const a=(depth[i+off]-d)*scale,b=(depth[i-off]-d)*scale
            if(a>.2||b>.2)shadow+=clamp(max(a,b)+max(-1,min(a,b))-.18,0,1)
          }
        }
        seed^=seed<<13
        seed^=seed>>>17
        seed^=seed<<5
        tone=rgba[i*4]*max(.37,1-shadow*.069)+seed/2147483648*(coarse?0:7.5)
        if(overlay)tone*=ref ? .75 : .42
      }
      if(ref) {
        const boundary = min(ghost[i-step],ghost[i+step],ghost[i-w*step],ghost[i+w*step])===-Infinity
        const lines = ((x+y*1.6)/(7*ratio))%1<.32
        if(boundary && (lines||!seen))tone=255
        else if(!seen) {tone=lines?170:90;opacity=155}
      }
      const k=i*4
      rgba[k]=rgba[k+1]=rgba[k+2]=tone
      rgba[k+3]=opacity
    }
    ctx.putImageData(image,0,0)
  }

  if(!canvas.hasAttribute('tabindex'))canvas.tabIndex=0
  canvas.style.cursor='grab'
  canvas.style.touchAction='none'
  on('pointerdown',e=>{
    if(e.button!==0||drag)return
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch}
    canvas.style.cursor='grabbing'
  })
  on('pointermove',e=>{
    if(e.pointerId!==drag?.id)return
    const step=PI/max(170,min(canvas.clientHeight,canvas.clientWidth))
    yaw=drag.yaw+step*(e.clientX-drag.x)
    pitch=drag.pitch+step*(e.clientY-drag.y)
    schedule(true)
  })
  function release(e) {
    if(e.pointerId!==drag?.id)return
    drag=null
    canvas.style.cursor='grab'
    schedule()
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])on(name,release)
  on('wheel',e=>{
    if(document.activeElement!==canvas||e.ctrlKey)return
    e.preventDefault()
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1)
    zoom=clamp(zoom*exp(-.0018*delta),.45,4)
    schedule(true)
  },{passive:false})
  on('keydown',e=>{
    if(e.altKey||e.metaKey||e.ctrlKey)return
    switch(e.key) {
      case 'ArrowLeft': yaw-=.13;break
      case 'ArrowRight': yaw+=.13;break
      case 'ArrowUp': pitch-=.13;break
      case 'ArrowDown': pitch+=.13;break
      case '+': case '=': zoom=min(4,zoom*1.19);break
      case '-': zoom=max(.45,zoom/1.19);break
      case 'Home': case '0': reset();break
      default:return
    }
    e.preventDefault()
    schedule(true)
  })
  on('dblclick',reset)
  const observer=new ResizeObserver(()=>schedule())
  observer.observe(canvas)
  reset()
  return {
    set,reset,
    mode(name){style=name;schedule()},
    progress(t){time=clamp(t,0,1);schedule(time<1)},
    destroy(){
      observer.disconnect()
      events.abort()
      clearTimeout(refine)
      cancelAnimationFrame(frame)
      canvas.style.cursor=canvas.style.touchAction=''
    }
  }
}
