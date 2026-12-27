import {sub,mul,add,norm,local,angle,shift,orthogonal} from './motion.mjs'
import {start,attach,sensors,nextTime,rows,emit} from './grammar.mjs'

// Only the cropped, reindexed measurements cross this boundary.
export function crop(trace,cut){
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
export function solve({nodes,links}){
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
