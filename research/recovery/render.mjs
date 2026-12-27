import {mul} from './motion.mjs'

// Centerline sweeps and measured oriented profiles share one renderer.
export function geometry(trace,profile=trace.nodes[0].profile){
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
