// Generated with node research/recovery/build.mjs
(function(){
"use strict"
const vectors=(()=>{
// Column frames. A rule operates in its parent's coordinates.
const add=(a,b,s=1)=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]]
const sub=(a,b)=>add(a,b,-1)
const mul=(a,k)=>a.map(x=>x*k)
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const norm=a=>Math.hypot(...a)
const unit=a=>mul(a,1/(norm(a)||1))
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const apply=(F,v)=>add(add(mul(F[0],v[0]),F[1],v[1]),F[2],v[2])
const local=(F,v)=>F.map(u=>dot(u,v))
const times=(F,Q)=>Q.map(v=>apply(F,v))
const I=[[1,0,0],[0,1,0],[0,0,1]]
const inverse=F=>I.map(v=>local(F,v))
const angle=R=>Math.acos(Math.min(1,Math.max(-1,(R[0][0]+R[1][1]+R[2][2]-1)/2)))
function orthogonal(F){
  const x=unit(F[0]), z=unit(cross(x,F[1]))
  if(norm(x)<.9||norm(z)<.9)throw Error('Singular frame')
  return [x,cross(z,x),z]
}
function rotate(v,axis,theta){
  const c=Math.cos(theta)
  return add(add(mul(v,c),cross(axis,v),Math.sin(theta)),axis,dot(axis,v)*(1-c))
}
function turn(axis,theta){
  return I.map(v=>rotate(v,axis,theta))
}

// A rigid displacement between consecutive stations. Fractional steps
// interpolate position and orientation together, including translations.
function motion(a,b){
  const Q=times(b.F,inverse(a.F)), theta=angle(Q)
  const d=sub(b.p,apply(Q,a.p))
  if(theta<1e-7)return {theta:0,d}
  let axis=[Q[1][2]-Q[2][1],Q[2][0]-Q[0][2],Q[0][1]-Q[1][0]]
  if(norm(axis)<1e-8)axis=Q.map((v,k)=>add(v,I[k])).sort((a,b)=>norm(b)-norm(a))[0]
  axis=unit(axis)
  const drift=mul(axis,dot(d,axis))
  const v=sub(d,drift)
  const center=mul(add(v,cross(axis,v),1/Math.tan(theta/2)),.5)
  return {theta,axis,drift,center}
}
function shift(pose,m,s){
  if(!s||!m)return pose
  if(!m.theta)return {...pose,p:add(pose.p,m.d,s)}
  const R=turn(m.axis,s*m.theta)
  return {...pose,p:add(add(m.center,apply(R,sub(pose.p,m.center))),m.drift,s),F:times(R,pose.F)}
}
return {add,sub,mul,dot,norm,unit,cross,apply,local,times,I,inverse,angle,orthogonal,rotate,turn,motion,shift}
})()
const grammar=(()=>{
const {add,sub,norm,apply,times,motion,shift}=vectors

// The only external inputs to a rollout are the seed and the observation
// horizon. The start state is always zero. Front order follows birth order.
function start(seed){
  return {...seed,parent:-1,t:0,state:0,age:0,gap:1,transport:null,branch:'',dist:0}
}
function attach(a,b,slot,n,state,continuation,parent){
  const same=a.state===state
  const transport=same?a.transport:continuation?motion(a,continuation):null
  return {...b,parent,state,age:same?a.age+1:0,
    gap:same?a.gap/n:1,transport,branch:a.branch+slot,dist:norm(sub(b.p,a.p))}
}
function sensors(a){
  const span=a.transport?norm(sub(shift(a,a.transport,-a.gap).p,shift(a,a.transport,a.gap).p)):0
  return {span,age:a.age,width:a.r,step:a.dist,time:a.t,height:a.p[1]}
}
function nextTime(clock,a){
  return clock.kind==='elapsed'?a.t+clock.rate:Math.max(a.t,(a.age+2)*clock.rate)
}
function emit(a,op){
  const b={p:add(a.p,apply(a.F,op.d),op.q**a.age),F:times(a.F,op.Q),r:a.r*op.scale}
  return shift(b,a.transport,op.offset*a.gap)
}
function rows(nodes){
  const layers=new Map()
  for(let i=0;i<nodes.length;i++){
    const a=nodes[i], key=a.state+'/'+a.age
    if(!layers.has(key))layers.set(key,[])
    layers.get(key).push(i)
  }
  return layers.values()
}
function grow(program,limit=1,siteLimit=Infinity){
  const {rules,seed}=program
  const nodes=[start(seed)],links=[]
  let capped=false
  for(let i=0;i<nodes.length;i++){
    if(nodes.length>24000)throw Error('Exceeded 24,000 sites')
    const a=nodes[i],rule=rules[a.state]
    if(!rule)continue
    const t=nextTime(rule.clock,a)
    if(t>limit+1e-8)continue
    if(!Number.isFinite(t)||a.branch.length>1024)throw Error('Invalid growth clock')
    const g=rule.test
    const n=!g?rule.count:(sensors(a)[g.key]>g.cut)===g.more?2:1
    // A bounded search stops before a fork that would cross the site budget.
    if(nodes.length+n>siteLimit){capped=true;break}
    const ops=rule.cases[n]
    const children=ops.map(op=>({...emit(a,op),t}))
    const cont=children[ops.findIndex(op=>op.to===a.state)]
    for(let j=0;j<n;j++){
      if(children[j].p.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6))throw Error('Unbounded motion')
      nodes.push(attach(a,children[j],j,n,ops[j].to,cont,i))
    }
  }
  for(const row of rows(nodes)){
    const a=nodes[row[0]], link=rules[a.state]?.join
    if(!link||a.age%link.period!==link.phase)continue
    for(let j=1;j<row.length;j++)links.push([row[j-1],row[j]])
  }
  return {nodes,links,capped}
}
return {start,attach,sensors,nextTime,emit,rows,grow}
})()
const fit=(()=>{
const {sub,mul,add,norm,local,angle,shift,orthogonal}=vectors
const {start,attach,sensors,nextTime,rows,emit}=grammar

// Only the cropped, reindexed measurements cross this boundary.
function crop(trace,cut){
  const byParent=trace.nodes.map(()=>[])
  trace.nodes.forEach(({parent,t},i)=>{if(parent>=0 && t<=cut+1e-9)byParent[parent].push(i)})
  const queue=[0],index=new Map(),nodes=[]
  for(let i=0;i<queue.length;i++){
    const j=queue[i], {parent,p,F,r,t}=trace.nodes[j]
    index.set(j,i)
    nodes.push({parent:index.get(parent)??-1,p:p.slice(),F:F.map(x=>x.slice()),r,t})
    queue.push(...byParent[j])
  }
  const links=trace.links.filter(([i,j])=>index.has(i)&&index.has(j)).map(([i,j])=>[index.get(i),index.get(j)])
  return {nodes,links}
}

const sq=x=>x*x
const ds=(a,b)=>sq(a[0]-b[0])+sq(a[1]-b[1])+sq(a[2]-b[2])
const avg=a=>a.reduce((x,y)=>x+y,0)/a.length
const center=a=>mul(a.reduce((x,y)=>add(x,y),[0,0,0]),1/a.length)
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]
const relative=(a,b)=>b.F.map(v=>local(a.F,v))
const edge=(i,j)=>Math.min(i,j)+'/'+Math.max(i,j)
const penalty=1e-7

function chooseClock(group){
  const dt=group.map(({a,kids:[b]})=>b.t-a.t)
  const ticks=group.filter(({a,kids:[b]})=>b.t>a.t+1e-10).map(({a,kids:[b]})=>b.t/(a.age+2))
  const options=[{kind:'elapsed',rate:avg(dt)}]
  if(ticks.length)options.push({kind:'layer',rate:median(ticks)})
  let best={cost:Infinity}
  for(const clock of options){
    if(clock.rate<1e-10)continue
    const cost=group.reduce((v,{a,kids})=>v+sq(nextTime(clock,a)-kids[0].t),0)
    if(cost+1e-12<best.cost)best={cost,clock}
  }
  return best
}

// An exact scan of all binary cuts in each one-dimensional sensor.
function chooseTest(group){
  const doubles=group.filter(g=>g.kids.length===2).length
  if(!doubles||doubles===group.length)return {cost:0,test:null,count:1+Number(!!doubles)}
  let best={cost:Infinity}
  for(const key of Object.keys(group[0].features)){
    const pairs=group.map(g=>[g.features[key],g.kids.length-1]).sort(([x],[y])=>x-y)
    let left=0
    for(let i=1;i<pairs.length;i++){
      left+=pairs[i-1][1]
      const lo=pairs[i-1][0], hi=pairs[i][0]
      if(hi-lo<1e-8)continue
      const wrong=left+pairs.length-i-(doubles-left)
      const more=wrong<=pairs.length-wrong
      const cost=Math.min(wrong,pairs.length-wrong)+penalty
      if(cost<best.cost)best={cost,test:{key,cut:(lo+hi)/2,more,lo,hi},count:null}
    }
  }
  return best
}

function chooseLinks(layers,sites,links){
  let best={cost:0,join:null}
  const stats=[]
  for(const row of layers){
    const age=sites[row[0]].age
    let matches=0
    for(let j=1;j<row.length;j++)if(links.has(edge(row[j-1],row[j])))matches++
    stats.push({age,delta:row.length-1-2*matches})
  }
  for(let period=1;period<=8;period++)for(let phase=0;phase<period;phase++){
    const cost=stats.reduce((s,r)=>s+(r.age%period===phase?r.delta:0),penalty)
    if(cost<best.cost)best={cost,join:{period,phase}}
  }
  return best
}

function gain(data){
  const x=data.map(u=>u.a.age), y=data.map(u=>Math.log(Math.max(norm(u.d),1e-12)))
  const mx=avg(x),my=avg(y)
  let xy=0,xx=0
  for(let i=0;i<x.length;i++){
    xx+=sq(x[i]-mx)
    xy+=(x[i]-mx)*(y[i]-my)
  }
  return xx?Math.exp(xy/xx):1
}
function chooseStep(samples,slot,to){
  const offsets=[0]
  if(samples[0].kids.length===2){
    const spread=samples.filter(({a})=>a.transport?.theta>1e-6).map(({a,kids})=>
      angle(relative(kids[0],kids[1]))/(2*a.transport.theta*a.gap))
    if(spread.length){
      const k=median(spread)
      if(k>1e-6)offsets.push((slot?1:-1)*k,(slot?-1:1)*k)
    }
  }
  let best={cost:Infinity}
  for(const offset of offsets){
    const data=samples.map(({a,kids})=>{
      const target=kids[slot],b=shift(target,a.transport,-offset*a.gap)
      return {a,target,d:local(a.F,sub(b.p,a.p)),Q:relative(a,b),s:b.r/a.r}
    })
    const scale=avg(data.map(u=>u.s))
    const Q=orthogonal([0,1,2].map(k=>center(data.map(u=>u.Q[k]))))
    const g=gain(data)
    for(const q of Math.abs(g-1)>1e-8?[1,g]:[1]){
      const d=center(data.map(u=>mul(u.d,q**-u.a.age)))
      const op={to,d,Q,scale,q,offset}
      let cost=penalty*(1+Number(q!==1)+Number(offset!==0))
      for(const {a,target:b} of data){
        const c=emit(a,op)
        cost+=ds(c.p,b.p)/Math.max(1e-12,ds(a.p,b.p))+sq(c.r/b.r-1)
        for(let j=0;j<3;j++)cost+=ds(c.F[j],b.F[j])
      }
      if(cost<best.cost)best={cost,op}
    }
  }
  return best
}

function fitRouting({nodes,children,links,seed},table){
  const sites=[start(seed)],groups=table.map(()=>[]),byState=table.map(()=>[])
  for(let i=0;i<nodes.length;i++){
    const a=sites[i],indices=children[i]
    if(!indices.length)continue // the observation window censors the tips
    const kids=indices.map(j=>nodes[j]),routing=table[a.state]
    const cont=kids[routing.findIndex(s=>s===a.state)]
    groups[a.state].push({a,kids,features:sensors(a)})
    indices.forEach((index,j)=>{sites[index]=attach(a,kids[j],j,kids.length,routing[j],cont,i)})
  }
  if(groups.some(g=>!g.length))return null
  for(const row of rows(sites))byState[sites[row[0]].state].push(row)
  let cost=links.size+penalty*table.length
  const rules=groups.map((group,s)=>{
    const time=chooseClock(group),gate=chooseTest(group),link=chooseLinks(byState[s],sites,links)
    cost+=time.cost+gate.cost+link.cost
    const cases={}
    for(const n of [1,2]){
      const samples=group.filter(g=>g.kids.length===n)
      if(!samples.length)continue
      cases[n]=[]
      for(let j=0;j<n;j++){
        const {op,cost:c}=chooseStep(samples,j,table[s][j])
        cost+=c
        cases[n].push(op)
      }
    }
    return {clock:time.clock,test:gate.test,count:gate.count,join:link.join,cases}
  })
  return {cost,program:{seed,rules}}
}

// One or two latent states. Two ordered output slots per state.
// No species labels, target parameters, held-out samples or example imports.
function solve({nodes,links}){
  const {p,F,r}=nodes[0]
  const children=nodes.map(()=>[])
  nodes.forEach((a,i)=>{if(i)children[a.parent].push(i)})
  if(nodes.length<2||children.some(a=>a.length>2))throw Error('Expected unary or binary growth')
  const input={nodes,children,links:new Set(links.map(([i,j])=>edge(i,j))),seed:{p,F,r}}
  const tables=[[[0,0]]]
  for(let m=0;m<16;m++)tables.push([[m&1,m>>1&1],[m>>2&1,m>>3&1]])
  let best={cost:Infinity}
  for(const table of tables){
    try{
      const fit=fitRouting(input,table)
      if(fit&&fit.cost<best.cost-1e-10)best=fit
    }catch(err){
      if(err.message!=='Singular frame')throw err
    }
  }
  if(!best.program)throw Error('No finite rule fits these observations')
  return best
}
return {crop,solve}
})()
const evaluate=(()=>{
const {norm,sub}=vectors

// Identify a site by the path of ordered child slots from the root.
// Cross-links are additional undirected edges, not part of the path.
function addresses({nodes,links},cut){
  const paths=[],counts=new Uint8Array(nodes.length),sites=new Map(),bars=new Set()
  nodes.forEach((a,i)=>{
    paths[i]=i?paths[a.parent]+counts[a.parent]++:''
    if(a.t>cut+1e-8)sites.set(paths[i],a)
  })
  for(const [i,j] of links)if(Math.max(nodes[i].t,nodes[j].t)>cut+1e-8){
    bars.add([paths[i],paths[j]].sort().join('/'))
  }
  return {sites,bars}
}

function score(reference,prediction,cut){
  const ref=addresses(reference,cut),pred=addresses(prediction,cut)
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
  for(const {p} of reference.nodes)for(let i=0;i<3;i++){
    lo[i]=Math.min(lo[i],p[i])
    hi[i]=Math.max(hi[i],p[i])
  }
  const diag=norm(sub(hi,lo))||1
  let matched=0,bars=0,common=0,squared=0
  for(const [path,a] of ref.sites){
    const b=pred.sites.get(path)
    if(!b)continue
    const distance=norm(sub(a.p,b.p))/diag
    squared+=distance*distance
    common++
    if(distance<=1e-5 && Math.abs(a.r/b.r-1)<=1e-5 &&
       Math.abs(a.t-b.t)<=1e-6 && a.F.every((v,j)=>norm(sub(v,b.F[j]))<=1e-5))matched++
  }
  for(const pair of ref.bars)if(pred.bars.has(pair))bars++
  const result=(hits,actual,generated)=>({hits,actual,generated,f1:actual+generated?2*hits/(actual+generated):null})
  return {sites:result(matched,ref.sites.size,pred.sites.size),links:result(bars,ref.bars.size,pred.bars.size),
    common,rms:common?Math.sqrt(squared/common):null}
}
return {score}
})()
const benchmarks=(()=>{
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
const render=(()=>{
const {mul}=vectors

// Centerline sweeps and measured oriented profiles share one renderer.
function geometry(trace,profile=trace.nodes[0].profile){
  const {nodes,links}=trace
  const edges=[],rings=[]
  for(const a of nodes){
    if(profile)rings.push([a.p,mul(a.F[0],a.r),mul(a.F[2],a.r),a.t])
    else if(a.parent>=0){
      const p=nodes[a.parent]
      edges.push([p.p,a.p,Math.min(p.r,1.36*a.r),a.r,a.t])
    }
  }
  for(const [i,j] of links){
    const a=nodes[i],b=nodes[j]
    edges.push([a.p,b.p,.38*a.r,.38*b.r,Math.max(a.t,b.t)])
  }
  return {edges,rings}
}
return {geometry}
})()
const traits=(()=>{
const {sub,dot,cross,norm}=vectors

// Descriptive measurements made after prediction. These cannot be used
// to rank candidate programs. Both traces use the same measurement axes.
function separation(a,b){
  return Math.acos(Math.min(1,Math.max(-1,dot(a,b)/(norm(a)*norm(b)))))
}
const degrees=t=>t*180/Math.PI
const perTurn=(a,b)=>2*Math.PI/separation(a.F[0],b.F[0])
function measure(kind,{nodes}){
  const first=nodes[0],next=nodes[1]
  const children=i=>nodes.filter(a=>a.parent===i)
  const vectors=i=>children(i).map(a=>sub(a.p,nodes[i].p))
  if(kind==='plant'){
    const [a,b]=vectors(1),[c,d]=vectors(2)
    return [degrees(separation(a,b)),degrees(separation(cross(a,b),cross(c,d))),norm(c)/norm(a)]
  }
  if(kind==='shell'){
    const count=perTurn(first,next)
    const last=nodes.at(-1)
    const radius=a=>Math.hypot(a.p[0],a.p[1])
    return [count,(last.r/first.r)**(count/(nodes.length-1)),(radius(last)-last.r)/(radius(last)+last.r)]
  }
  if(kind==='bryo'){
    const [axis,side]=vectors(0)
    return [axis[1]*perTurn(first,next),degrees(separation(side,[0,1,0])),nodes.length]
  }
}
const labels={
  plant:['Fork angle','Plane rotation','Length ratio'],
  shell:['Sections per turn','Expansion per turn','Inner / outer radius'],
  bryo:['Rise per turn','Branch inclination','Total sites']
}
function compare(kind,reference,prediction){
  const ref=measure(kind,reference),pred=measure(kind,prediction)
  return labels[kind].map((label,i)=>({label,reference:ref[i],prediction:pred[i],unit:
    (kind==='plant'&&i<2)||(kind==='bryo'&&i===1)?'°':''}))
}
return {compare}
})()
const template="<div class=\"gr-heading\">\n  <div>\n    <h1 id=\"gr-title\">Recovering <em>growth rules</em></h1>\n    <p>Fit one grammar to early growth and test it on the rest of each synthetic form.</p>\n  </div>\n  <a href=\"#research/8579187/7\" class=\"gr-history pill\"><svg aria-hidden=\"true\"><use href=\"#grid\"/></svg> Lattice census</a>\n</div>\n<div class=\"gr-bench\">\n  <div class=\"gr-visual\">\n    <div class=\"gr-row gr-tools\">\n      <div id=\"gr-modes\" class=\"gr-group\" role=\"group\" aria-label=\"Specimen view\">\n        <button data-mode=\"model\" aria-pressed=\"true\">Recovered</button>\n        <button data-mode=\"reference\" aria-pressed=\"false\">Reference</button>\n        <button data-mode=\"overlay\" aria-pressed=\"false\">Overlay</button>\n      </div>\n      <span id=\"gr-compact\"></span>\n      <button id=\"gr-home\" class=\"gr-icon\" title=\"Reset camera\" aria-label=\"Reset camera\"><svg><use href=\"#refresh\"/></svg></button>\n    </div>\n    <div class=\"gr-window\">\n      <canvas id=\"gr-view\" aria-label=\"Growth model. Drag or use the arrow keys to rotate. Focus and scroll to zoom.\"></canvas>\n      <button id=\"gr-observed\" title=\"Jump to the end of the observation window\"><canvas id=\"gr-input\" tabindex=\"-1\" aria-hidden=\"true\"></canvas><span id=\"gr-cut-label\"></span></button>\n      <span id=\"gr-busy\" role=\"status\" hidden>Fitting rules…</span>\n    </div>\n    <div class=\"gr-row gr-caption\"><span id=\"gr-legend\">Drag to rotate · Click and scroll to zoom</span><span id=\"gr-phase\"></span></div>\n    <div class=\"gr-playback\">\n      <button id=\"gr-play\" class=\"gr-icon\" aria-label=\"Play growth\"></button>\n      <div class=\"gr-track\"><input type=\"range\" id=\"gr-time\" min=\"0\" max=\"100\" value=\"100\" step=\"0.1\" aria-label=\"Growth time\"><i></i></div>\n      <output for=\"gr-time\" id=\"gr-now\">100%</output>\n    </div>\n  </div>\n  <div class=\"gr-panel\">\n    <div id=\"gr-choices\" role=\"group\" aria-label=\"Synthetic reference\"></div>\n    <div class=\"gr-row gr-select\">\n      <select id=\"gr-variant\" aria-label=\"Reference form\"></select>\n      <button id=\"gr-random\" class=\"pill\" title=\"Draw new parameters and fit again\"><svg aria-hidden=\"true\"><use href=\"#shuffle\"/></svg> New sample</button>\n    </div>\n    <div class=\"gr-row\"><span>Growth observed</span><span id=\"gr-size\"></span></div>\n    <div class=\"gr-group\" id=\"gr-cuts\" role=\"group\" aria-label=\"Fraction of growth time observed\"></div>\n    <div class=\"gr-results\" aria-live=\"polite\">\n      <div class=\"gr-row\"><span id=\"gr-test-label\">Prediction on unseen growth</span><a href=\"#gr-details\" id=\"gr-info\" aria-label=\"How predictions are scored\" title=\"How predictions are scored\"><svg><use href=\"#info\"/></svg></a></div>\n      <div class=\"gr-score\"><strong id=\"gr-percent\"></strong><div id=\"gr-counts\"></div></div>\n      <div id=\"gr-feedback\"></div>\n    </div>\n    <div class=\"gr-row gr-edit\"><span>Adjust the inferred rule</span><button id=\"gr-restore\">Reset</button></div>\n    <div class=\"gr-tweak\"><label for=\"gr-gain\">Turn</label><input id=\"gr-gain\" type=\"range\" min=\"55\" max=\"145\" value=\"100\"><output for=\"gr-gain\"></output></div>\n    <div class=\"gr-tweak\"><label for=\"gr-step\">Step length</label><input id=\"gr-step\" type=\"range\" min=\"70\" max=\"130\" value=\"100\"><output for=\"gr-step\"></output></div>\n    <div class=\"gr-tweak\" id=\"gr-spacing\"><label for=\"gr-span\">Fork threshold</label><input id=\"gr-span\" type=\"range\" min=\"80\" max=\"120\" value=\"100\"><output for=\"gr-span\"></output></div>\n  </div>\n</div>\n<div class=\"gr-row gr-program\">\n  <h2>Inferred program</h2>\n  <button id=\"gr-download\" class=\"pill\"><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4\"/></svg>Program JSON</button>\n</div>\n<div class=\"gr-explain\">\n  <div><h3 id=\"gr-name\"></h3><p id=\"gr-summary\"></p>\n    <table aria-label=\"Measurements after prediction\" id=\"gr-traits\">\n      <thead><tr><th>Trait</th><th>Reference</th><th>Model</th></tr></thead>\n      <tbody></tbody>\n    </table>\n    <p id=\"gr-observation\"></p>\n  </div>\n  <div id=\"gr-rules\"></div>\n</div>\n<details id=\"gr-details\">\n  <summary>What the grammar knows and how the test works</summary>\n  <div class=\"gr-method\">\n    <div><h3>Measurements</h3><p>Each example is an idealized model of a form discussed by McGhee. I give the fitter only the early sites, including their times, positions, orientations, radii, ordered parent connections and crossbars. The renderer separately receives the choice of drawing tubes along the edges or joining successive circular sections.</p>\n      <p>The percentage refers to elapsed growth time. In a branching crown, the last few divisions account for most sites.</p></div>\n    <div><h3>Rule search</h3><p>Every tip makes one or two descendants. I test 17 ways to assign up to two states to those descendants, then fit local shifts, turns, scaling and timing. Decisions can depend on age, time, height, width, step length or estimated neighbor span.</p>\n      <p>Span extrapolates the motion between successive sites of a parent axis to estimate where adjacent tips would lie. A fork can separate its daughters along that motion. A periodic rule can join neighboring tips of equal age.</p></div>\n    <div><h3>Prediction</h3><p>The fitted program starts again from one seed and grows to the same time limit. I compare only sites after the cutoff. Each match needs the same branch address, time, position, radius and orientation. Position tolerance is 0.001% of the reference diagonal.</p>\n      <p>The site score divides twice the matches by the sum of predicted and reference site counts. Extra sites lower the score. I also measure the root mean square position error at shared addresses as a fraction of the reference diagonal, and check crossbars separately by their endpoint addresses.</p></div>\n  </div>\n</details>\n<details>\n  <summary>Biological scope and model sources</summary>\n  <div class=\"gr-method\">\n    <div><h3>Branching plants</h3><p>These deterministic shoots use equal bifurcation, rotation of the branching plane and taper. The model omits spore capsules and competition for light. See <a href=\"https://www.nationalacademies.org/read/4910/chapter/11\">Niklas on early plant form</a>.</p></div>\n    <div><h3>Coiled shells</h3><p>Successive circular apertures expand and rotate around a common axis. Shading marks the sampled sections. Ribs and other ornament are omitted from the geometry. See <a href=\"https://www.palaeo-electronica.org/content/2015/1120-gastropod-heterochrony-model\">the Raup coiling model</a>.</p></div>\n    <div><h3>Bryozoan colonies</h3><p>A helical axis carries a branching sheet with regular crossbars. The spacing rule approximates the geometry of <i>Archimedes</i>. See <a href=\"https://palaeo-electronica.org/2006_2/helical/helical.pdf#page=5\">the helical growth model</a>.</p></div>\n  </div>\n  <p>These tests measure recovery of synthetic geometry. The reference equations and the grammar share modeling assumptions. The experiment cannot establish how a fossil grew or whether a form was adaptive. The book is George McGhee’s <a href=\"https://doi.org/10.1017/CBO9780511618369\"><i>The Geometry of Evolution</i></a>.</p>\n</details>"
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
})()