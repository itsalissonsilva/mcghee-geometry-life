import {examples,observe} from '../recovery/benchmarks.mjs'
import {measure} from './measure.mjs'

// Reference records need not arrive in breadth-first order. Apply the
// same whole-emission cutoff and preserve links between retained sites.
export function limitTrace(trace,cap){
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
export function references(cap){
  return examples.flatMap(g=>g.variants.map(({name},index)=>{
    const trace=limitTrace(observe(g.id,index),cap)
    return {...measure(trace),trace,label:name,group:g.label,id:g.id+'/'+index}
  }))
}
