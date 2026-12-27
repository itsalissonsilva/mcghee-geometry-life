// The base layer depends only on the projection, not on the selection or
// the reference set. References never contribute to the density of the map.
function createPlot(canvas,onPick,onReference){
  const ctx=canvas.getContext('2d'),base=document.createElement('canvas')
  const ink=base.getContext('2d'),events=new AbortController()
  const on=(name,fn,options={})=>canvas.addEventListener(name,fn,{...options,signal:events.signal})
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
  const font='px "Segoe UI", Arial, sans-serif'
  const tile=16
  let points=[],refs=[],labels=[],x=0,y=1,selected,active,chosen,over,drag
  let width,height,dpr,left,right,top,bottom,sx,sy,columns,heads,next,projected
  let u=0,v=0,span=1,dirty=true,frame=0
  const X=p=>left+(p.v[x]-u)*sx
  const Y=p=>bottom-(p.v[y]-v)*sy
  const visible=p=>p&&p.v[x]>=u&&p.v[x]<=u+span&&p.v[y]>=v&&p.v[y]<=v+span
  const position=e=>{
    const b=canvas.getBoundingClientRect()
    return [(e.clientX-b.left)*width/b.width,(e.clientY-b.top)*height/b.height]
  }

  function schedule(rebuild=false){
    dirty=dirty||rebuild
    if(!frame)frame=requestAnimationFrame(draw)
  }
  function setWindow(a,b,range){
    span=clamp(range,1/64,1)
    u=clamp(a,0,1-span)
    v=clamp(b,0,1-span)
    over=null
    canvas.style.touchAction=span<1?'none':'pan-y'
    canvas.style.cursor=drag?'grabbing':span<1?'grab':'crosshair'
    schedule(true)
  }
  function reset(){setWindow(0,0,1)}
  function zoom(k,a,b){
    const range=clamp(span*k,1/64,1)
    const fx=clamp((a-left)/(right-left),0,1)
    const fy=clamp((bottom-b)/(bottom-top),0,1)
    setWindow(u+fx*(span-range),v+fy*(span-range),range)
  }
  function select(id){
    selected=id
    chosen=points[id-1]?.id===id?points[id-1]:points.find(p=>p.id===id)
    if(chosen&&!visible(chosen))setWindow(chosen.v[x]-span/2,chosen.v[y]-span/2,span)
    schedule()
  }
  function set(data){
    const swap=x!==data.x||y!==data.y
    const changed=swap||labels[x]!==data.labels[x]||labels[y]!==data.labels[y]||points!==data.points
    ;({points,x,y,labels,active}=data)
    refs=data.refs||[]
    over=null
    if(swap)reset()
    if(changed)dirty=true
    select(data.selected)
  }

  // Accumulate radially weighted point counts at the actual projected
  // coordinates. A compressive brightness scale keeps sparse tails visible.
  // The linked lists in screen tiles also support picking dense areas.
  function cloud(){
    const w=base.width,h=base.height
    columns=Math.ceil(width/tile)
    heads=new Int32Array(columns*Math.ceil(height/tile)).fill(-1)
    if(next?.length!==points.length){
      next=new Int32Array(points.length)
      projected=new Float32Array(points.length*2)
    }
    let count=0
    for(let i=points.length-1;i>=0;i--){
      const p=points[i]
      if(!visible(p))continue
      const a=X(p),b=Y(p)
      const bin=Math.floor(a/tile)+columns*Math.floor(b/tile)
      next[i]=heads[bin]
      heads[bin]=i
      projected[count++]=a*dpr-.5
      projected[count++]=b*dpr-.5
    }
    const image=ink.createImageData(w,h),density=new Float32Array(w*h)
    const mean=.5*count/((right-left)*(bottom-top))
    const r=dpr*clamp(1.15/Math.max(.01,mean)**.17,1.12,2.65)
    const inv=1/(r*r)
    for(let i=0;i<count;i+=2){
      const a=projected[i],b=projected[i+1]
      for(let j=Math.ceil(b-r);j<=b+r;j++){
        const line=1-(j-b)*(j-b)*inv
        for(let k=Math.ceil(a-r);k<=a+r;k++){
          const f=line-(k-a)*(k-a)*inv
          if(f>0)density[j*w+k]+=f*f
        }
      }
    }
    const contrast=9/(1+mean*2)
    for(let i=0;i<density.length;i++){
      if(!density[i])continue
      const a=i*4
      image.data[a]=image.data[a+1]=image.data[a+2]=255
      image.data[a+3]=255*(1-1/Math.sqrt(1+contrast*density[i]))
    }
    ink.putImageData(image,0,0)
  }

  function axes(){
    ink.save()
    ink.globalCompositeOperation='destination-over'
    ink.font=(width<335?11:12)+font
    ink.fillStyle='#aaa'
    ink.lineWidth=1
    const raw=span/Math.max(3,Math.min(6,Math.floor(Math.min((right-left)/51,(bottom-top)/34))))
    const power=10**Math.floor(Math.log10(raw))
    const step=[1,2,2.5,5,10].find(n=>n*power>=raw-1e-10)*power
    const tick=n=>String(+n.toFixed(5))
    function line(a,b,c,d){
      ink.beginPath()
      ink.moveTo(a,b)
      ink.lineTo(c,d)
      ink.stroke()
    }
    ink.textAlign='center'
    ink.textBaseline='top'
    for(let i=Math.ceil(u/step-1e-8);i*step<u+span+1e-8;i++){
      const a=left+(i*step-u)*sx
      ink.strokeStyle='#242424'
      line(a,top,a,bottom)
      ink.strokeStyle='#747474'
      line(a,bottom,a,bottom+4)
      ink.fillText(tick(i*step),a,bottom+8)
    }
    ink.textAlign='right'
    ink.textBaseline='middle'
    for(let i=Math.ceil(v/step-1e-8);i*step<v+span+1e-8;i++){
      const a=bottom-(i*step-v)*sy
      ink.strokeStyle='#242424'
      line(left,a,right,a)
      ink.strokeStyle='#747474'
      line(left-4,a,left,a)
      ink.fillText(tick(i*step),left-8,a)
    }
    ink.strokeStyle='#575757'
    line(left,top,left,bottom)
    line(left,bottom,right,bottom)
    ink.font=(width<335?12:13)+font
    ink.textAlign='center'
    ink.fillStyle='#cecece'
    ink.fillText(labels[x]||'',(left+right)/2,height-10,right-left)
    ink.translate(10,(top+bottom)/2)
    ink.rotate(-Math.PI/2)
    ink.fillText(labels[y]||'',0,0,bottom-top)
    ink.restore()
  }

  function marker(p,diamond,highlight){
    const a=X(p),b=Y(p)
    ctx.save()
    ctx.translate(a,b)
    ctx.beginPath()
    if(diamond){
      ctx.rotate(Math.PI/4)
      const size=highlight?5.7:4
      ctx.rect(-size,-size,size*2,size*2)
    }else ctx.arc(0,0,highlight?7:4.5,0,Math.PI*2)
    ctx.fillStyle=diamond&&highlight?'white':'#000'
    ctx.fill()
    ctx.lineWidth=4
    ctx.strokeStyle='#000'
    ctx.stroke()
    ctx.lineWidth=1.6
    ctx.strokeStyle='#fff'
    ctx.stroke()
    if(!diamond&&highlight){
      ctx.beginPath()
      ctx.arc(0,0,3,0,Math.PI*2)
      ctx.fillStyle='white'
      ctx.fill()
    }
    ctx.restore()
  }
  function tooltip(p){
    const text=[p.label||'Program #'+p.id,labels[x]+'   '+p.v[x].toFixed(5),labels[y]+'   '+p.v[y].toFixed(5)]
    ctx.font='12'+font
    const w=Math.min(width-8,Math.ceil(Math.max(...text.map(t=>ctx.measureText(t).width)))+24)
    const a=clamp(X(p)+w+16<width?X(p)+13:X(p)-w-13,4,width-w-4)
    const b=clamp(Y(p)-82,4,height-76)
    ctx.fillStyle='#101010f7'
    ctx.fillRect(a,b,w,72)
    ctx.lineWidth=1
    ctx.strokeStyle='#555'
    ctx.strokeRect(a,b,w,72)
    ctx.textAlign='left'
    ctx.textBaseline='middle'
    text.forEach((t,i)=>{
      ctx.fillStyle=i?'#ccc':'#fff'
      ctx.fillText(t,a+12,b+17+i*19,w-24)
    })
  }
  function draw(){
    frame=0
    if(canvas.clientWidth<120||canvas.clientHeight<120)return
    if(dirty){
      width=canvas.clientWidth
      height=canvas.clientHeight
      dpr=clamp(window.devicePixelRatio||1,1.5,2.5)
      const w=Math.round(width*dpr),h=Math.round(height*dpr)
      if(canvas.width!==w||canvas.height!==h||base.width!==w||base.height!==h){
        canvas.width=base.width=w
        canvas.height=base.height=h
      }
      left=span<.1?66:span<.5?61:54
      right=width-22
      top=15
      bottom=height-48
      sx=(right-left)/span
      sy=(bottom-top)/span
      ink.setTransform(dpr,0,0,dpr,0,0)
      cloud()
      axes()
      dirty=false
    }
    ctx.setTransform(1,0,0,1,0,0)
    ctx.fillStyle='#000'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(base,0,0)
    ctx.setTransform(dpr,0,0,dpr,0,0)
    if(visible(chosen)){
      ctx.save()
      ctx.setLineDash([3,4])
      ctx.strokeStyle='#ddd9'
      ctx.beginPath()
      ctx.moveTo(left,Y(chosen))
      ctx.lineTo(X(chosen),Y(chosen))
      ctx.lineTo(X(chosen),bottom)
      ctx.stroke()
      ctx.restore()
      marker(chosen,false,true)
    }
    for(const p of refs)if(visible(p)&&p.id!==active)marker(p,true,false)
    const ref=refs.find(p=>p.id===active)
    if(visible(ref))marker(ref,true,true)
    if(visible(over)){
      if(over!==chosen&&over!==ref)marker(over,typeof over.id==='string',false)
      tooltip(over)
    }
  }

  function nearest(a,b,cycle=false){
    if(dirty||!heads)return null
    const distance=p=>(X(p)-a)**2+(Y(p)-b)**2
    let best=null,min=8**2
    for(const p of refs)if(visible(p)&&distance(p)<min){
      best=p
      min=distance(p)
    }
    if(best)return best
    min=13**2
    const col=Math.floor(a/tile),row=Math.floor(b/tile)
    let alt=null
    for(let j=row-1;j<=row+1;j++)for(let k=col-1;k<=col+1;k++){
      if(k<0||k>=columns)continue
      for(let i=heads[j*columns+k];i>=0;i=next[i]){
        const p=points[i],d=distance(p)
        if(d<min){
          best=p
          alt=null
          min=d
        }else if(cycle&&d===min&&p.id>selected&&(!alt||p.id<alt.id))alt=p
      }
    }
    return alt&&chosen&&distance(chosen)===min?alt:best
  }
  function pick(p){
    if(!p)return
    over=null
    if(typeof p.id==='string')onReference(p.id)
    else{
      select(p.id)
      onPick(p.id)
    }
  }
  function step(dx,dy){
    if(!points.length)return
    const a=visible(chosen)?X(chosen):(left+right)/2
    const b=visible(chosen)?Y(chosen):(top+bottom)/2
    let best=null,min=Infinity
    for(const p of points){
      if(!visible(p)||p===chosen)continue
      const ax=X(p)-a,ay=Y(p)-b
      if(ax*dx+ay*dy<=0)continue
      const d=ax*ax+ay*ay+3*(ax*dy-ay*dx)**2
      if(d<min){min=d;best=p}
    }
    pick(best)
  }

  canvas.tabIndex=0
  if(!canvas.hasAttribute('aria-label'))canvas.setAttribute('aria-label','Morphospace. Arrow keys select nearby points. Plus and minus zoom. Home resets the view.')
  on('pointerdown',e=>{
    if(e.button!==0||drag||!width)return
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(e.pointerId)
    const [a,b]=position(e)
    drag={id:e.pointerId,a,b,u,v,moved:false}
    over=null
    schedule()
  })
  on('pointermove',e=>{
    if(!width)return
    const [a,b]=position(e)
    if(drag){
      if(e.pointerId!==drag.id)return
      const dx=a-drag.a,dy=b-drag.b
      if(Math.abs(dx)+Math.abs(dy)>5)drag.moved=true
      if(drag.moved&&span<1)setWindow(drag.u-dx/sx,drag.v+dy/sy,span)
    }else{
      const p=nearest(a,b)
      canvas.style.cursor=p?'pointer':span<1?'grab':'crosshair'
      if(p!==over){over=p;schedule()}
    }
  })
  function release(e){
    if(e.pointerId!==drag?.id)return
    const moved=drag.moved
    drag=null
    canvas.style.cursor=span<1?'grab':'crosshair'
    if(!moved&&e.type==='pointerup')pick(nearest(...position(e),true))
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])on(name,release)
  on('pointerleave',()=>{over=null;schedule()})
  on('dblclick',reset)
  on('wheel',e=>{
    if(document.activeElement!==canvas||e.ctrlKey||drag||!width)return
    e.preventDefault()
    zoom(Math.exp(e.deltaY*(e.deltaMode?0.05:.0018)),...position(e))
  },{passive:false})
  on('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||!width)return
    switch(e.key){
      case 'ArrowLeft':step(-1,0);break
      case 'ArrowRight':step(1,0);break
      case 'ArrowUp':step(0,-1);break
      case 'ArrowDown':step(0,1);break
      case '+':case '=':case '-':
        zoom(e.key==='-'?1.5:1/1.5,visible(chosen)?X(chosen):(left+right)/2,visible(chosen)?Y(chosen):(top+bottom)/2)
        break
      case 'Home':case '0':reset();break
      default:return
    }
    e.preventDefault()
  })
  const observer=new ResizeObserver(()=>schedule(true))
  observer.observe(canvas)
  reset()
  return {set,select,reset,destroy(){
    observer.disconnect()
    events.abort()
    cancelAnimationFrame(frame)
    canvas.style.cursor=canvas.style.touchAction=''
  }}
}
