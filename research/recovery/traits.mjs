import {sub,dot,cross,norm} from './motion.mjs'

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
export function compare(kind,reference,prediction){
  const ref=measure(kind,reference),pred=measure(kind,prediction)
  return labels[kind].map((label,i)=>({label,reference:ref[i],prediction:pred[i],unit:
    (kind==='plant'&&i<2)||(kind==='bryo'&&i===1)?'°':''}))
}
