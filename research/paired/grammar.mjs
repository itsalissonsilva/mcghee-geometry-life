// A mask changes which operators execute, never which parameters are drawn.
import {I,turn,apply,times} from '../recovery/motion.mjs'

export const mechanisms=['Reflection','Repetition','Regions','Expansion & fusion']
export const draws=18688
export const count=draws*16
export const cap=256
const X=[1,0,0],Y=[0,1,0],Z=[0,0,1],flip=[[-1,0,0],Y,Z]
const x=a=>turn(X,a), y=a=>turn(Y,a), z=a=>turn(Z,-a)

export function program(id){
  if(!Number.isInteger(id)||id<1||id>count)throw RangeError('Unknown program')
  const draw=((id-1)>>4)+1, mask=(id-1)&15
  let s=Math.imul(draw,0x9e3779b1)>>>0
  function u(){
    s=(s+0x6d2b79f5)>>>0
    let b=Math.imul(s^(s>>>15),s|1)
    b^=b+Math.imul(b^(b>>>7),b|61)
    return ((b^(b>>>14))>>>0)/4294967296
  }
  const uniform=(a,b)=>a+u()*(b-a)
  const log=(a,b)=>a*(b/a)**u()
  const integer=(a,b)=>Math.floor(uniform(a,b+1))
  const depth=u()<.54?1:u()<.83?2:3
  const rules=[]
  for(let i=0;i<=depth;i++){
    const n=i===0?integer(4,16):integer(1,7)
    const stride=integer(1,Math.max(1,Math.floor(n*.6)))
    const zones=Array.from({length:integer(2,4)},()=>({
      angle:uniform(-1.2,1.2),size:log(.36,2.4),width:log(.45,2.2),bend:uniform(-.75,.75),
      grow:u()>.14
    }))
    rules.push({
      n,stride,first:integer(0,n),zones,
      length:i?log(.18,1.45):log(.85,3.2),
      radius:log(.27,1.15),taper:log(.25,1.65),gain:log(.42,2.2),
      angle:(u()<.5?-1:1)*uniform(.18,2.95),azimuth:u()<.54?0:uniform(-Math.PI,Math.PI),
      phase:u()<.53?0:uniform(-Math.PI,Math.PI),drift:uniform(-.4,.4),
      curve:u()<.3?0:uniform(-2.7,2.7),twist:i&&u()<.45?uniform(-2.8,2.8):0,
      swelling:log(1.25,6.2),center:u(),spread:log(.085,.6)
    })
  }
  return {id,draw,mask,rules}
}

// A reflected frame has opposite handedness, so descendants inherit reflection.
export function grow(p){
  const {mask,rules}=p,mirror=mask&1,serial=mask&2,regional=mask&4,expand=mask&8
  const nodes=[],links=[],jobs=[{level:0,parent:-1,F:I,length:rules[0].length,r:.1,t:0}]
  let capped=false
  outer:for(let a=0;a<jobs.length;a++){
    const {level,parent,F,length,r,t}=jobs[a],rule=rules[level],n=rule.n
    let prev=parent,frame=F,origin=parent<0?[0,0,0]:nodes[parent].p
    let scale=length/n
    const inc=rule.gain**(1/n)
    if(Math.abs(1-inc)>1e-10)scale=length*(1-inc)/(1-rule.gain)
    for(let j=parent<0?0:1;j<=n;j++){
      if(nodes.length===cap){capped=true;break outer}
      const f=j/n,zone=regional?rule.zones[Math.min(Math.floor(f*rule.zones.length),rule.zones.length-1)]:null
      if(j){
        const d=apply(frame,[0,scale,0])
        origin=[origin[0]+d[0],origin[1]+d[1],origin[2]+d[2]]
        scale*=inc
        frame=times(frame,times(x((rule.curve+(zone?.bend||0))/n),z(rule.twist/n)))
      }
      const base=r*rule.taper**f
      const swelling=expand?1+(rule.swelling-1)*Math.exp(-.5*((f-rule.center)/rule.spread)**2):1
      const time=t+f
      const index=nodes.length
      nodes.push({p:origin,r:base*swelling*(zone?.width??1),parent:prev,t:time,axis:a,level})
      prev=index
      if(level+1===rules.length||zone?.grow===false)continue
      const at=Math.max(rule.first,parent<0?0:1)
      if(serial?(j-at)%rule.stride!==0:j!==at)continue
      const branch=times(y(rule.azimuth+(j-at)*rule.phase),z(rule.angle+rule.drift*(j-at)+(zone?.angle??0)))
      const job={level:level+1,parent:index,F:times(frame,branch),
        length:length*rules[level+1].length*(zone?.size??1),
        r:base*rules[level+1].radius*(zone?.width??1),t:time}
      jobs.push(job)
      if(mirror)jobs.push({...job,F:times(frame,times(flip,branch))})
    }
  }
  // Join the deepest overlap between each pair of nonlocal axes. Immediate
  // neighbors through the attachment point already share material.
  if(expand){
    const contacts=new Map()
    for(let i=1;i<nodes.length;i++){
      const a=nodes[i],par=nodes[a.parent]
      for(let j=0;j<i;j++){
        const b=nodes[j]
        if(a.axis===b.axis||a.parent===j||par.parent===j||b.parent===a.parent)continue
        const r=a.r+b.r,dx=a.p[0]-b.p[0]
        if(dx>r||dx< -r)continue
        const dy=a.p[1]-b.p[1],dz=a.p[2]-b.p[2],d=dx*dx+dy*dy+dz*dz
        if(d>=r*r)continue
        const pair=a.axis*cap+b.axis,score=d/(r*r)
        if(!contacts.has(pair)||contacts.get(pair).score>score)contacts.set(pair,{i,j,score})
      }
    }
    for(const {i,j} of contacts.values())links.push([i,j])
  }
  const end=Math.max(...nodes.map(n=>n.t))
  for(const n of nodes)n.t/=end
  return {nodes,links,capped}
}
