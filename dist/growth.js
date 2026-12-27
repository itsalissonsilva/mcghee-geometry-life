// Shape generators use y as the upward axis. Store tapered segments in world
// space so rotating the camera leaves both the specimen and its counts intact.
const Growth = (() => {
  const {sin,cos,PI,min,max,abs,sqrt,hypot,floor,ceil} = Math
  const rad=PI/180, tau=2*PI
  const add=(a,b,s=1)=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s]
  const mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  const unit=a=>mul(a,1/(hypot(...a)||1))
  const noise=i=>{const n=sin(i*78.233+4.865)*43758.5453;return n-floor(n)}
  const up=[0,1,0]
  const clip=x=>max(0,min(1,x))

  // A symmetric, finite-depth version of Niklas's branching experiment.
  // A branch's binary address fixes its threshold, independently of the
  // traversal order. A change in P never redraws surviving forks at random.
  function plant({angle,twist,prob}){
    const parts=[]
    let tips=0,altitude=0
    function branch(start,axis,side,level,id,length,radius){
      const end=add(start,axis,length)
      const last=level===7 || (level>0 && noise(id*13+1192)>=prob)
      const topRadius=last?min(.024,radius*.88):radius*.91
      const curve=add(mul(side,(noise(id*27)-.5)*.17),up,-.13)
      let prev=start,r0=radius
      const steps=level<4?10:5
      for(let i=1;i<=steps;i++) {
        const t=i/steps
        const pos=add(add(start,axis,length*t),curve,length*t*(1-t))
        const r=radius*(1-t)+topRadius*t+radius*.07*t**8
        parts.push([prev,pos,r0,r,0,level+t])
        prev=pos
        r0=r
      }
      if(last){
        tips++
        const facing=unit(add(axis,up,.16))
        const size=(.86+noise(id*16)*.28)*(1+(7-level)*.10)
        const base=add(end,facing,.008)
        const sizeProfile=[.014,.024,.032,.036,.037,.035,.031,.022,.005]
        let tip=base
        for(let k=1;k<sizeProfile.length;k++){
          const p=add(base,facing,.020*k*size)
          parts.push([tip,p,sizeProfile[k-1]*size,sizeProfile[k]*size,1,k])
          tip=p
        }
        altitude+=tip[1]
        return
      }
      const side0=unit(add(side,axis,-dot(side,axis)))
      const t=level===0?0:twist*rad
      const rot=add(mul(side0,cos(t)),cross(axis,side0),sin(t))
      for(const sign of [-1,1]){
        const child=id*2+(sign+1)/2
        const deflect=rad*angle*sign
        const normal=add(mul(axis,cos(deflect)),rot,sin(deflect))
        const plane=add(mul(rot,cos(deflect)),axis,-sin(deflect))
        const len=length*(level ? .789 : .86)*(.936+.128*noise(child*17))
        branch(end,normal,plane,level+1,child,len,radius*.754)
      }
    }
    const trunk=1.04
    branch([0,0,0],up,[1,0,0],0,1,trunk,.109)
    return {parts,tips,mean:altitude/(tips*trunk)}
  }

  // Helical filter sheet after Raup, McGhee and McKinney. The root of each
  // primary branch sits on a helix of radius 2. The upper turn tapers.
  // A symmetric fork tests the span of its neighbours, using the model's
  // tenth-unit setting for XMIN and 72 increments per completed revolution.
  function bryo({pitch,lean,spacing}){
    const parts=[], turns=2.8, rise=72*pitch, slope=lean*rad
    const reach=sin(slope), climb=cos(slope)
    const point=(u,s,ridge=0)=>{
      const theta=tau*u+.72
      const r=2+s*reach+ridge
      return [r*cos(theta),rise*u+s*climb,r*sin(theta)]
    }
    const steps=144, n=Math.ceil(steps*turns)
    for(let j=0;j<n;j++){
      const u=j/steps,v=min((j+1)/steps,turns)
      const thickness=.40*(1-.66*(u/turns)**9)
      parts.push([point(u,0),point(v,0),thickness,thickness,2,u])
      parts.push([point(u,0,-.395),point(v,0,-.395),.09,.09,3,u])
    }
    let tips=0
    let nodes=Array.from({length:23},(_,i)=>({u:i/8,delta:1/8,p:point(i/8,0),id:i+1}))
    for(let k=1;k<=25;k++){
      const row=[],s=k/2
      for(const node of nodes){
        const {u,delta,p,id}=node
        if (s>12.5*min(1,turns-u)+1e-5){tips++;continue}
        const span=hypot(2*(2+s*reach)*sin(tau*delta),2*delta*rise)
        const split=span>spacing*.1*(.89+.22*noise(id*31)) && k>1 && k<25
        const width=.164-.055*k/25
        const count=split?2:1
        for(let j=0;j<count;j++){
          const e=split?delta*(j?1:-1)*.25:0
          const v=max(0,u+e)
          if(v>turns || s>12.5*min(1,turns-v)+.2) continue
          const q=point(v,s)
          const m=add(mul(add(p,q),.5),[0,1,0],.02*noise(29*id))
          parts.push([p,m,width,width*.95,2,s],[m,q,width*.95,width,2,s])
          // Raised cups and cross ties give the sheet its fenestrate texture.
          const out=[-climb*cos(tau*v+.72),reach,-climb*sin(tau*v+.72)]
          parts.push([m,add(m,out,.162),.099,.116,3,s])
          row.push({p:q,u:v,delta:delta/count,id:split?2*id+1000+j:id})
        }
      }
      if(k%2===0){
        for(let j=1;j<row.length;j++){
          const A=row[j-1].p,B=row[j].p
          if(hypot(...add(A,B,-1))<2.4)parts.push([A,B,.053,.053,4,s])
        }
      }
      nodes=row
    }
    return {parts,tips:tips+nodes.length,rise}
  }
  const cache=new Map()
  function model(kind,p){
    const key=kind==='plant'?[p.angle,p.twist,p.prob].join('/'):[p.pitch,p.lean,p.spacing].join('|')
    if(!cache.has(key)){
      if(cache.size>=5)cache.delete(cache.keys().next().value)
      cache.set(key,kind==='plant'?plant(p):bryo(p))
    }
    return cache.get(key)
  }
  function viewFor(kind){
    return kind==='plant'?{yaw:.29,pitch:.30,roll:-.02,zoom:1}:{yaw:-.16,pitch:.39,roll:-.21,zoom:1}
  }

  // Orthographic projection and a small depth buffer for intersecting stems.
  // Each tapered segment has round caps. Solve for its front surface along
  // the viewing ray, including segments that point nearly at the camera.
  function render(canvas,kind,params,camera,quality='detail',wire=false){
    const {parts}=model(kind,params)
    const {pitch,yaw,roll}=camera
    const cy=cos(yaw),sy=sin(yaw),cp=cos(pitch),sp=sin(pitch),cr=cos(roll),sr=sin(roll)
    function project([x,y,z]){
      const a=x*cy+z*sy, b=z*cy-x*sy
      const c=-y*cp+b*sp
      return [cr*a-sr*c,sr*a+cr*c,y*sp+b*cp]
    }
    let x0=1e5,y0=1e5,z0=1e5,x1=-1e5,y1=-1e5,z1=-1e5
    const shapes=[]
    const w=canvas.width,h=canvas.height, tiny=quality==='thumb', detail=quality==='detail'
    for(let i=0;i<parts.length;i++){
      const [a,b,r,s,material,band]=parts[i]
      if((tiny||wire) && material===3)continue
      const A=project(a),B=project(b)
      x0=min(x0,A[0]-r,B[0]-s);y0=min(y0,A[1]-r,B[1]-s);z0=min(z0,A[2],B[2])
      x1=max(x1,A[0]+r,B[0]+s);y1=max(y1,A[1]+r,B[1]+s);z1=max(z1,A[2],B[2])
      shapes.push([A,B,r,s,material,band])
    }
    const S=.922*min(w/(x1-x0),h/(y1-y0))
    const xMid=(w-(x0+x1)*S)*.5,yMid=(h-(y0+y1)*S)*.5
    const ctx=canvas.getContext('2d'), image=ctx.createImageData(w,h),pixels=image.data
    const Z=new Float32Array(w*h).fill(-1e6)
    const midZ=.5*(z0+z1)*S,depth=max(w*.25,S*(z1-z0))
    const minR=tiny ? .68 : detail ? .67 : .59
    for(const [A,B,r1,r2,mat,band] of shapes){
      const ax=xMid+A[0]*S, ay=yMid+A[1]*S, az=A[2]*S
      const dx=(B[0]-A[0])*S, dy=(B[1]-A[1])*S,dz=(B[2]-A[2])*S
      const enlarge=tiny && kind==='plant'?1.33:1
      const r=max(minR,S*r1*enlarge),s=max(minR,S*r2*enlarge)
      const big=max(r,s)
      const left=max(0,ceil(min(ax,ax+dx)-big)),right=min(w-1,floor(max(ax,ax+dx)+big))
      const top=max(0,ceil(min(ay,ay+dy)-big)),bottom=min(h-1,floor(max(ay,ay+dy)+big))
      const len2=dx*dx+dy*dy+1e-9, inv=1/len2, len=sqrt(len2)
      const L=sqrt(len2+dz*dz), tilt=dz/L, taper=(s-r)/L
      const palette=mat===0?[121,195,137]:mat===1?[247,156,49]:
        mat===2?[238,135,103]:mat===3?[255,197,136]:[208,133,96]
      const tint=mat===0 ? .8+band*.04 : mat===1 ? .91+.07*sin(band*.97) : mat===4 ? .9 : 1
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const u=x-ax,v=y-ay
        const along=(dx*u+dy*v)*inv
        const line=(dx*v-dy*u)/len
        if(abs(line)>big)continue
        const radius=r+(s-r)*clip(along)
        const face=sqrt(max(0,radius*radius-line*line))
        const t=clip(along+tilt*face/len)
        const wid=r+(s-r)*t, X=u-dx*t, Y=v-dy*t
        const dist=wid*wid-X*X-Y*Y
        if(dist<0)continue
        const root=sqrt(dist),z=az+t*dz+root,i=y*w+x
        if(z<Z[i])continue
        const nx=X/wid-taper*dx/L,ny=Y/wid-taper*dy/L,nz=root/wid-taper*dz/L
        const flank=line/wid
        const grain=((Math.imul((x+817)*971+(y+53)*2377,1656672917)^(x*y*53617))>>>0)/4294967296-.5
        let level=.28+max(0,-nx*.57-ny*.66+nz*.45)*.83
        const edge=(1-clip(nz))**3
        const gloss=clip(-nx*.30-ny*.37+nz*.88)**16
        const near=clip(.58+(z-midZ)/depth)
        level*=tint*(.58+near*.56)
        let sheen=(gloss*.40+edge*.38)*(.56+.67*near)
        if(detail){
          level+=grain*.14
          if(mat===0) level+=.045*sin(45*flank+band*.9)+.026*cos(97*flank)
          if(mat===1) level+=.12*cos(flank*13)+.04*sin(band*3+t)
          if(mat===2) level+=.05*cos(flank*11)
        }
        if(wire){
          const rail=abs(flank)>.8||abs(flank)<.15
          const crossbar=(mat===0 && t<.09)||(mat===1 && abs(t-.5)<.12)
          if(kind==='bryo' && mat!==4 && abs(flank)<.62 && wid>1.6) continue
          if(kind==='plant'&&!rail&&!crossbar && wid>1)continue
          level=1.3
          sheen=.15
        }
        const k=i*4
        pixels[k]=10+palette[0]*level+210*sheen
        pixels[k+1]=10+palette[1]*level+192*sheen
        pixels[k+2]=14+palette[2]*level+144*sheen
        pixels[k+3]=255
        Z[i]=z
      }
    }
    if(detail&&!wire){
      const offsets=[]
      for(const f of [.007,.024]){
        for(let n=0;n<10;n++){
          const r=w*f
          offsets.push([Math.round(cos(n*tau/10)*r)+w*Math.round(sin(n*tau/10)*r),r])
        }
      }
      for(let i=0;i<Z.length;i++){
        const z=Z[i]
        if(z< -1e5)continue
        let shade=1
        for(let k=0;k<offsets.length;k++){
          const [o,r]=offsets[k]
          const delta=(Z[i+o]-z)/r
          if(delta>.37 && delta<12)shade-=.032*min(1,delta-.37)
        }
        for(let j=4*i;j<4*i+3;j++)pixels[j]*=shade
      }
    }
    ctx.putImageData(image,0,0)
  }
  return {render,viewFor,model}
})()
