import {I,turn,times} from '../recovery/motion.mjs'

// Slot 0 has the same destination on both sides of a test. Slot order
// matters to the continuation, the inherited displacement and the joins.
function choices(states){
  const out=[]
  for(const kind of ['one','two','test']){
    for(let i=0;i<states;i++){
      if(kind==='one')out.push({kind,to:[i]})
      else for(let j=0;j<states;j++)out.push({kind,to:[i,j]})
    }
  }
  return out
}
const binary=choices(2)
export const structures=[
  ...choices(1).map(a=>[a]),
  ...binary.filter(a=>a.to.includes(1)).flatMap(a=>binary.map(b=>[a,b]))
]

// A separate, reproducible stream per ID, independent of worker count.
function stream(id){
  let s=Math.imul(id,0x9e3779b1)>>>0
  return ()=>{
    s=(s+0x6d2b79f5)>>>0
    let v=Math.imul(s^(s>>>15),s|1)
    v^=v+Math.imul(v^(v>>>7),v|61)
    return ((v^(v>>>14))>>>0)/4294967296
  }
}

function operation(g,to,offset=0){
  // Project a step in the local frame and bend about -Z, then roll about Y.
  const {heading,h,length,bend,roll,q,scale}=g
  const side=Math.sin(heading)*length
  const d=[side*Math.cos(h),length*Math.cos(heading),side*Math.sin(h)]
  const Q=times(turn([0,0,-1],bend),turn([0,1,0],roll))
  return {to,d,Q,q,scale,offset}
}

export function sample(id){
  if(!Number.isInteger(id)||id<1||id>4096*structures.length)throw RangeError('Unknown program ID')
  const skeleton=structures[(id-1)>>>12],u=stream(id)
  const seed={p:[0,0,0],F:I.map(v=>v.slice()),r:.1}
  const sign=()=>u()<.5?-1:1
  const integer=(lo,hi)=>lo+Math.floor(u()*(hi-lo+1))
  const between=(lo,hi)=>lo+(hi-lo)*u()
  // A permutation of 4,096 non-overlapping log-length strata per skeleton.
  const stratum=(Math.imul(id-1,2653)+789)&4095
  const initial=.14*10**((stratum+u())/4096)
  const branched=skeleton.some(s=>s.kind!=='one')
  const ticks=skeleton.map(({kind})=>{
    if(kind==='one')return Math.round(6*(256/6)**u())
    if(kind==='test')return integer(7,u()<.5?14:48)
    return integer(6,u()<.75?12:32)
  })

  // Draw total growth factors over the local clock, keeping both long
  // chains and rapidly dividing programs on a bounded numerical scale.
  function move(t,length,split){
    const mode=u()
    const q=mode<.26?1:Math.exp((mode<.72?between(-2.7,-.12):between(.12,3))/t)
    const scale=u()<.38?q:u()<.2?1:Math.exp(-between(.15,3.4)/t)
    const bend=sign()*(split?between(.12,1.48):u()<.16?0:Math.min(2.6,1.5*32**u()/t))
    const roll=u()<.27?0:sign()*(u()<.45?Math.abs(bend)*u()*.5:between(.02,Math.PI))
    const heading=split?bend:u()<.72?bend*(u()<.5?1:.5):between(-1.55,1.55)
    const h=heading===bend||u()<.8?0:between(-Math.PI,Math.PI)
    return {length,q,scale,bend,roll,heading,h}
  }
  const genes=ticks.map((t,i)=>move(t,i?initial*between(.35,1.85):initial,false))
  function test(i,inherits){
    const g=genes[i],t=ticks[i]
    if(inherits&&u()<.5)return {key:'span',cut:genes[1-i].length*between(.4,5),more:true}
    const key=['age','time','step','height','width'][integer(0,4)]
    const cut={
      age:integer(0,Math.floor(.7*t))+.5,
      time:between(.05,.8),
      step:g.length*between(.5,1.5),
      height:g.length*between(-1,4),
      width:seed.r*g.scale**between(.2,.7*t)
    }[key]
    return {key,cut,more:key==='width'?g.scale>1:u()<.72}
  }

  const rules=skeleton.map(({kind,to},i)=>{
    const t=ticks[i],g=genes[i],other=skeleton[1-i]
    // Only a terminal state can use the layer clock. On any path the
    // elapsed time or the terminal layer index strictly advances.
    const layer=i===1&&to.every(x=>x===i)&&u()<.5
    const clock={kind:layer?'layer':'elapsed',rate:1/t}
    const inherits=!!other&&other.to.includes(0)&&other.to.includes(1)
    const gate=kind==='test'?test(i,inherits):null
    const cases={}
    if(kind!=='two')cases[1]=[operation(g,to[0])]
    if(kind!=='one'){
      const same=to[0]===to[1]
      // Shared translations, opposed rotations and independent operations
      // are all available. Never rely solely on an offset at the seed.
      const canSpread=i===1&&inherits&&(other.kind==='two'||other.to[0]===0)
      if(canSpread&&u()<.5){
        const gap=between(.1,.48)
        cases[2]=[operation(g,to[0],-gap),operation(g,to[1],gap)]
      }else if(u()<(same?.72:.22)){
        const a=move(t,g.length,true)
        const b={...a,heading:-a.heading,bend:-a.bend}
        cases[2]=[operation(a,to[0]),operation(b,to[1])]
      }else{
        const a=same?move(t,g.length,true):g
        const b=move(t,g.length*between(.32,1.42),true)
        if(!same&&u()<.5)Object.assign(b,{q:a.q,scale:a.scale})
        cases[2]=[operation(a,to[0]),operation(b,to[1])]
      }
    }
    let join=null
    if(branched&&u()<(inherits?.42:.14)){
      const period=integer(1,8)
      join={period,phase:integer(0,period-1)}
    }
    return {clock,test:gate,count:gate?null:to.length,cases,join}
  })
  return {seed,rules}
}
