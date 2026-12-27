import {add,sub,norm,apply,times,motion,shift} from './motion.mjs'

// The only external inputs to a rollout are the seed and the observation
// horizon. The start state is always zero. Front order follows birth order.
export function start(seed){
  return {...seed,parent:-1,t:0,state:0,age:0,gap:1,transport:null,branch:'',dist:0}
}
export function attach(a,b,slot,n,state,continuation,parent){
  const same=a.state===state
  const transport=same?a.transport:continuation?motion(a,continuation):null
  return {...b,parent,state,age:same?a.age+1:0,
    gap:same?a.gap/n:1,transport,branch:a.branch+slot,dist:norm(sub(b.p,a.p))}
}
export function sensors(a){
  const span=a.transport?norm(sub(shift(a,a.transport,-a.gap).p,shift(a,a.transport,a.gap).p)):0
  return {span,age:a.age,width:a.r,step:a.dist,time:a.t,height:a.p[1]}
}
export function nextTime(clock,a){
  return clock.kind==='elapsed'?a.t+clock.rate:Math.max(a.t,(a.age+2)*clock.rate)
}
export function emit(a,op){
  const b={p:add(a.p,apply(a.F,op.d),op.q**a.age),F:times(a.F,op.Q),r:a.r*op.scale}
  return shift(b,a.transport,op.offset*a.gap)
}
export function rows(nodes){
  const layers=new Map()
  for(let i=0;i<nodes.length;i++){
    const a=nodes[i], key=a.state+'/'+a.age
    if(!layers.has(key))layers.set(key,[])
    layers.get(key).push(i)
  }
  return layers.values()
}
export function grow(program,limit=1,siteLimit=Infinity){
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

