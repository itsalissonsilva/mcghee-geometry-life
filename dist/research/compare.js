(function(){
"use strict"
const lib_benchmarks=(()=>{
// Synthetic reference observations, computed independently of the learner.
// F has three right-handed world-space columns. A measured section lies
// in the first and third columns, with its normal along the second.
const examples = [
  {
    id: 'plant', label: 'Branching plants',
    description: 'A vertical stem divides seven times. Each pair of shoots opens at the same angle, and the plane of the fork rotates as the stems taper.',
    variants: [
      { name: 'Spore crown', angle: 27, twist: 55 },
      { name: 'Flat fan', angle: 28, twist: 0 },
      { name: 'Crossed forks', angle: 33, twist: 90 }
    ]
  },
  {
    id: 'shell', label: 'Coiled shells',
    description: 'The opening enlarges as it turns about an axis. Four turns of circular sections record its position, orientation and radius.',
    variants: [
      { name: 'Ammonite', w: 2.05, d: 0.38, t: 0 },
      { name: 'Turret shell', w: 1.28, d: 0.25, t: 4.20 },
      { name: 'Open coil', w: 2.5, d: 0.50, t: 0 }
    ]
  },
  {
    id: 'bryo', label: 'Bryozoan colonies',
    description: 'Branches extend from a helical axis. A branch divides when the span between its neighbors exceeds a threshold. Crossbars connect the resulting sheet.',
    variants: [
      { name: 'Archimedes', pitch: 0.17, lean: 60, spacing: 20 },
      { name: 'Tall helix', pitch: 0.32, lean: 48, spacing: 24 },
      { name: 'Flat tiers', pitch: 0.12, lean: 90, spacing: 18 }
    ]
  }
]

const rad = Math.PI / 180
const { cos, sin } = Math
const combine = (a,u,b,v) => a.map((x,i) => x*u + b[i]*v)
const cross = (a,b) => [
  a[1]*b[2]-a[2]*b[1],
  a[2]*b[0]-a[0]*b[2],
  a[0]*b[1]-a[1]*b[0]
]

// A symmetric Niklas-style bifurcation model with branching probability
// one. The lengths and widths follow the deterministic Explorer envelope.
function stemTrace({angle,twist}) {
  const F = [[1,0,0],[0,1,0],[0,0,1]]
  const nodes = [
    {parent:-1, p:[0,0,0], F, r:0.093, t:0, profile:false},
    {parent:0, p:[0,1,0], F, r:0.093*0.754, t:1/8, profile:false}
  ]
  let active = [1]
  for(let k=0;k<7;k++) {
    const next = []
    for(const parent of active) {
      const [side,axis] = nodes[parent].F
      for(const sign of [-1,1]) {
        const a = sign*angle*rad
        const y = combine(axis,cos(a),side,sin(a))
        const plane = combine(side,cos(a),axis,-sin(a))
        const x = combine(plane,cos(twist*rad),cross(y,plane),sin(twist*rad))
        const p = combine(nodes[parent].p,1,y,0.86*0.789**k)
        next.push(nodes.length)
        nodes.push({parent,p,F:[x,y,cross(x,y)],r:0.093*0.754**(k+2),t:(k+2)/8,profile:false})
      }
    }
    active = next
  }
  return {nodes,links:[]}
}

// Smooth Raup-style sections. At the lip the outer radius is one, the
// inner radius is D, and the center is displaced axially by T times its
// distance from the coiling axis. W is expansion over one full turn.
function apertureTrace({w,d,t:translation}) {
  const nodes = []
  for(let i=0;i<=256;i++) {
    const turns = (i-256)/64
    const theta = 2*Math.PI*turns + 0.91
    const scale = w**turns
    const center = scale*(1+d)/2
    const p = [center*cos(theta),center*sin(theta),center*translation]
    const F = [[cos(theta),sin(theta),0],[-sin(theta),cos(theta),0],[0,0,1]]
    nodes.push({parent:i-1,p,F,r:scale*(1-d)/2,t:i/256,profile:true})
  }
  return {nodes,links:[]}
}

// Deterministic Archimedes sheet in the Explorer convention, sampled at
// eight stations per turn. The angular coordinate u measures stations.
function colonyTrace({pitch,lean,spacing}) {
  const rise = 72*pitch
  const outward = sin(lean*rad)/2, upward = cos(lean*rad)/2
  const nodes = [], links = []
  function add(parent,u,j,t) {
    const theta = Math.PI*u/4 + 0.72
    const rho = 2+j*outward
    const p = [rho*cos(theta),u*rise/8+j*upward,rho*sin(theta)]
    const F = [[cos(theta),0,sin(theta)],[0,1,0],[-sin(theta),0,cos(theta)]]
    const index = nodes.length
    nodes.push({parent,p,F,r:j===0?0.37:0.11,t,profile:false})
    return index
  }
  for(let i=0;i<=24;i++) add(i-1,i,0,i/24)
  let row = []
  for(let i=0;i<24;i++) {
    const start = (i+1)/24
    row.push({u:i,gap:1,start,index:add(i,i,1,start)})
  }
  for(let j=2;j<=25;j++) {
    const next = []
    for(const {u,gap,start,index} of row) {
      // The two outer tips of a triple lie one gap on either side.
      // Measure the current span before advancing to the next row.
      const radius = 2+(j-1)*outward
      const span = Math.hypot(2*radius*sin(Math.PI*gap/4),2*gap*rise/8)
      const divide = span > spacing/10
      for(const v of divide?[u-gap/4,u+gap/4]:[u]) {
        const child = add(index,v,j,Math.max(start,j/25))
        next.push({u:v,gap:divide?gap/2:gap,start,index:child})
      }
    }
    // Negative offsets precede positive ones, preserving the front order.
    if(j%2===0) for(let i=1;i<next.length;i++) links.push([next[i-1].index,next[i].index])
    row = next
  }
  return {nodes,links}
}

// Reproducible continuous parameter draws for challenges beyond the gallery.
function challenge(id,seed){
  let state=seed>>>0
  const draw=(a,b)=>{
    state=(Math.imul(1664525,state)+1013904223)>>>0
    return a+(b-a)*state/4294967296
  }
  if(id==='plant')return {angle:draw(16,41),twist:draw(0,130)}
  if(id==='shell')return {w:draw(1.25,2.8),d:draw(.18,.64),t:draw(0,4)}
  if(id==='bryo')return {pitch:draw(.11,.34),lean:draw(50,90),spacing:draw(17,29)}
}

function observe(id,variant=0,seed=0) {
  const params = seed?challenge(id,seed):examples.find(item=>item.id===id)?.variants[variant]
  if(!params) throw new RangeError('Unknown reference or variant')
  return {plant:stemTrace,shell:apertureTrace,bryo:colonyTrace}[id](params)
}
return {examples,challenge,observe}
})()
const lib_measure=(()=>{
// All descriptors are defined on measured sites and rooted edges.
// No target classes, coordinate system or absolute length units enter the metric.
const labels=['Breadth','Depth','Mean bend','Directness','Fork density','Link density','Turn alignment','Step growth','Radius growth','Thickness']
const fields=labels.length+4
const clamp=x=>Math.max(0,Math.min(1,x))
const curve=x=>.5+Math.atan(6*x)/Math.PI
const sq=x=>x*x

// Square roots of the two smaller covariance eigenvalues relative to the largest.
function ratios(xx,yy,zz,xy,xz,yz){
  const q=(xx+yy+zz)/3
  if(q<=0)return [0,0]
  const a=xx-q,b=yy-q,c=zz-q
  const p=Math.sqrt((sq(a)+sq(b)+sq(c)+2*(sq(xy)+sq(xz)+sq(yz)))/6)
  if(p<1e-13*q)return [1,1]
  const det=a*b*c+2*xy*xz*yz-a*yz*yz-b*xz*xz-c*xy*xy
  const t=Math.acos(Math.min(1,Math.max(-1,det/(2*p*p*p))))/3
  const hi=q+2*p*Math.cos(t),lo=q+2*p*Math.cos(t+2*Math.PI/3)
  return [Math.sqrt(clamp((3*q-hi-lo)/hi)),Math.sqrt(clamp(lo/hi))]
}
function measure(trace){
  const {nodes,links}=trace,n=nodes.length,k=n-1
  const root=nodes[0].p,children=new Uint8Array(n),path=new Float64Array(n)
  let mx=0,my=0,mz=0,xx=0,yy=0,zz=0,xy=0,xz=0,yz=0
  let turn=0,bends=0,reach=0,forks=0,thick=0,step=0,rad=0
  let sx=0,sy=0,sz=0,turnWeight=0,maxD=0
  for(let i=0;i<n;i++){
    const a=nodes[i],p=a.p,x=p[0]-mx,y=p[1]-my,z=p[2]-mz
    mx+=x/(i+1);my+=y/(i+1);mz+=z/(i+1)
    xx+=x*(p[0]-mx);yy+=y*(p[1]-my);zz+=z*(p[2]-mz)
    xy+=x*(p[1]-my);xz+=x*(p[2]-mz);yz+=y*(p[2]-mz)
    const d2=sq(p[0]-root[0])+sq(p[1]-root[1])+sq(p[2]-root[2])
    maxD=Math.max(maxD,d2)
    if(!i)continue
    const b=nodes[a.parent],v=b.p
    if(++children[a.parent]===2)forks++
    const dx=p[0]-v[0],dy=p[1]-v[1],dz=p[2]-v[2]
    const len=Math.sqrt(dx*dx+dy*dy+dz*dz)
    path[i]=path[a.parent]+len
    reach+=path[i]?Math.sqrt(d2)/path[i]:0
    rad+=Math.log(a.r/b.r)
    thick+=a.r/(a.r+len)
    if(b.parent<0||!len)continue
    const u=nodes[b.parent].p,ex=v[0]-u[0],ey=v[1]-u[1],ez=v[2]-u[2]
    const prev=Math.sqrt(ex*ex+ey*ey+ez*ez)
    if(!prev)continue
    const inv=1/(prev*len)
    turn+=Math.acos(Math.min(1,Math.max(-1,(dx*ex+dy*ey+dz*ez)*inv)))
    const cx=(dy*ez-dz*ey)*inv,cy=(dz*ex-dx*ez)*inv,cz=(dx*ey-dy*ex)*inv
    sx+=cx;sy+=cy;sz+=cz
    turnWeight+=Math.sqrt(cx*cx+cy*cy+cz*cz)
    step+=Math.log(len/prev)
    bends++
  }
  const v=[...ratios(xx,yy,zz,xy,xz,yz),turn/(Math.PI*(bends||1)),reach/k,2*forks/k,links.length/k,
    turnWeight>1e-9?Math.sqrt(sx*sx+sy*sy+sz*sz)/turnWeight:0,curve(step/(bends||1)),curve(rad/k),thick/k].map(clamp)
  if(!v.every(Number.isFinite)||!Number.isFinite(maxD))throw Error('Non-finite measurement')
  // A cheap, rotation-invariant dispersion score for choosing one program per cell.
  // The participation ratio discounts a few very distant outliers.
  let fourth=0
  for(let i=0;i<n;i++){
    const p=nodes[i].p
    fourth+=sq(sq(p[0]-mx)+sq(p[1]-my)+sq(p[2]-mz))
  }
  const quality=fourth?clamp(sq(xx+yy+zz)/(fourth*(n+16))):0
  return {n,forks,links:links.length,capped:!!trace.capped,quality,v}
}
function encode(buffer,i,row){
  let pos=i*fields
  buffer[pos++]=row.n|(row.capped?0x8000:0)
  buffer[pos++]=row.forks
  buffer[pos++]=row.links
  buffer[pos++]=Math.round(row.quality*65535)
  for(const val of row.v)buffer[pos++]=Math.round(val*65535)
}
function decode(buffer,i,id=i+1){
  let pos=i*fields
  const first=buffer[pos++],n=first&32767,capped=!!(first&32768)
  const forks=buffer[pos++],links=buffer[pos++],quality=buffer[pos++]/65535
  const v=[]
  for(let j=0;j<labels.length;j++)v.push(buffer[pos++]/65535)
  return {id,n,capped,forks,links,quality,v}
}
function distance(a,b){
  let sum=0
  for(let i=0;i<labels.length;i++)sum+=sq(a[i]-b[i])
  return Math.sqrt(sum/labels.length)
}
return {labels,fields,clamp,measure,encode,decode,distance}
})()
const lib_reveal=(()=>{
const {examples,observe}=lib_benchmarks
const {measure}=lib_measure

// Reference records need not arrive in breadth-first order. Apply the
// same whole-emission cutoff and preserve links between retained sites.
function limitTrace(trace,cap){
  const children=trace.nodes.map(()=>[])
  for(let i=1;i<trace.nodes.length;i++)children[trace.nodes[i].parent].push(i)
  const order=[0]
  let capped=false
  for(let i=0;i<order.length;i++){
    const next=children[order[i]]
    if(order.length+next.length>cap){capped=true;break}
    order.push(...next)
  }
  const keys=new Map(order.map((id,i)=>[id,i]))
  const nodes=order.map(i=>({...trace.nodes[i],parent:keys.get(trace.nodes[i].parent)??-1}))
  const links=trace.links.filter(([a,b])=>keys.has(a)&&keys.has(b)).map(([a,b])=>[keys.get(a),keys.get(b)])
  return {nodes,links,capped}
}
function references(cap){
  return examples.flatMap(g=>g.variants.map(({name},index)=>{
    const trace=limitTrace(observe(g.id,index),cap)
    return {...measure(trace),trace,label:name,group:g.label,id:g.id+'/'+index}
  }))
}
return {limitTrace,references}
})()
window.atlasReferences=lib_reveal.references
})()