import {norm,sub} from './motion.mjs'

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

export function score(reference,prediction,cut){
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
