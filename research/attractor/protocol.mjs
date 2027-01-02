import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {program,grow,mechanisms} from '../paired/grammar.mjs'
import {audit,thresholds,cutoff} from '../paired/audit.mjs'
import {traitsOf,stride,traits} from '../paired/traits.mjs'
import {raw,verify} from '../paired/files.mjs'

export const plan={
  seed:'crab-perturbation-v1', focal:144076, siteTolerance:5,
  shocks:[5,20,50,100], step:10, steps:32, focalTrials:4096, controlTrials:256,
  radii:[.025,.05,.1], primary:.05, shellUpper:.075, lastSteps:8
}

export const vector=t=>traitsOf(t).map(x=>Math.round(x*255))
export function squared(a,b){
  let sum=0
  for(let i=0;i<a.length;i++)sum+=(a[i]-b[i])**2
  return sum
}
export const distance=sum=>Math.sqrt(sum/traits.length)/255

export function archive(){
  const m=verify(), c=verify('archive/comparisons.json')
  assert.equal(m.seal,c.blind)
  assert.deepEqual(m.traits,traits)
  assert.equal(c.results.crab.passes,1)
  assert.equal(c.results.crab.top,plan.focal)
  const rows=gunzipSync(raw('archive/forms.gz')),scores=gunzipSync(raw('archive/scores.gz'))
  const read=id=>{
    const k=(id-1)*stride
    return {id,sites:1+rows[k],cluster:rows[k+1]===255?null:1+rows[k+1],
      v:Array.from(rows.subarray(k+2,k+stride)),crab:scores.readUInt16LE(4*(id-1))}
  }
  const start=read(plan.focal),p=program(start.id),controls=[]
  for(let id=1+p.mask;id<=m.count;id+=16){
    const r=read(id)
    if(id!==start.id && r.cluster===start.cluster && Math.abs(r.sites-start.sites)<=plan.siteTolerance &&
        program(id).rules.length===p.rules.length)controls.push(id)
  }
  function replay(id){
    const t=grow(program(id)),row=read(id)
    assert.ok(!t.capped)
    assert.equal(t.nodes.length,row.sites)
    assert.deepEqual(vector(t),row.v)
    const a=audit(t).crab
    assert.equal(Math.round(a.score*32767)|(a.pass?32768:0),row.crab)
    return {...row,score:a.score,parts:a.parts,pass:a.pass}
  }
  return {start,controls,replay,blind:m.seal,comparison:c.seal}
}

// Mask 11 only. Keep discrete choices, including point masses at zero, fixed.
// Parameterize log-uniform variables in log space and use one sign of angle.
// A one-step stem has no gain effect or terminal bend after its only point.
export function coordinates(p){
  assert.equal(p.mask,11)
  const list=[]
  p.rules.forEach((r,i)=>{
    const last=i===p.rules.length-1
    function add(key,lo,hi,mode='linear'){
      assert.ok(r[key]>=lo && r[key]<=hi)
      const log=mode==='log', a=log?Math.log(lo):lo, b=log?Math.log(hi):hi
      const base=((log?Math.log(r[key]):r[key])-a)/(b-a)
      list.push({i,key,base,wrap:mode==='circle',decode:u=>log?Math.exp(a+u*(b-a)):a+u*(b-a)})
    }
    add('length',i?.18:.85,i?1.45:3.2,'log')
    if(i)add('radius',.27,1.15,'log')
    add('taper',.25,1.65,'log')
    if(r.n>1)add('gain',.42,2.2,'log')
    if(!last){
      if(r.angle<0)add('angle',-2.95,-.18)
      else add('angle',.18,2.95)
      if(r.azimuth!==0)add('azimuth',-Math.PI,Math.PI,'circle')
      if(r.n>1){
        if(r.phase!==0)add('phase',-Math.PI,Math.PI,'circle')
        add('drift',-.4,.4)
      }
    }
    if(!last || r.n>1){
      if(r.curve!==0)add('curve',-2.7,2.7)
      if(r.twist!==0)add('twist',-2.8,2.8)
    }
    add('swelling',1.25,6.2,'log')
    add('center',0,1)
    add('spread',.085,.6,'log')
  })
  return list
}

export function bound(u,wrap){
  // Every increment has absolute value at most 0.1.
  if(wrap)return u-Math.floor(u)
  return u<0?-u:u>1?2-u:u
}

// sfc32 with an independent, addressable starting state for each path.
export function stream(id,shock,trial){
  const key=[plan.seed,id,shock,trial].join('/')
  const seed=createHash('sha256').update(key).digest()
  let a=seed.readInt32LE(0),b=seed.readInt32LE(4),c=seed.readInt32LE(8),d=seed.readInt32LE(12)
  return ()=>{
    const t=(a+b+d)|0
    d=(d+1)|0
    a=b^(b>>>9)
    b=(c+(c<<3))|0
    c=(((c<<21)|(c>>>11))+t)|0
    return (t>>>0)/4294967296
  }
}

export function step(p,coords,state,scale,rng){
  for(let j=0;j<coords.length;j++){
    const {i,key,wrap,decode}=coords[j]
    state[j]=bound(state[j]+(2*rng()-1)*scale/1000,wrap)
    p.rules[i][key]=decode(state[j])
  }
}

export function sameShape(a,b){
  return a.nodes.length===b.nodes.length && a.nodes.every(({p,r,parent},i)=>{
    const n=b.nodes[i]
    return r===n.r && parent===n.parent && p.every((v,j)=>v===n.p[j])
  }) && JSON.stringify(a.links)===JSON.stringify(b.links)
}

export function failures(a){
  return a.parts.map((v,j)=>+(v<thresholds.crab[j])).join('')+Number(a.score<cutoff)
}

export const columns=['id','shock_per_mille','trial','changed','score0','failures0','crab_0_to_32',
  'ss0','ss1','ss32','min_ss_1_to_32','min_focal_ss_0_to_32']
export function batch({id,shock,trials,focalVector}){
  const p=program(id),base=grow(p),v=vector(base),coords=coordinates(p),lines=[]
  assert.ok(!base.capped)
  for(let trial=0;trial<trials;trial++){
    // Every coordinate is overwritten on the first step. Each later step
    // starts at the previous state, even when the score falls.
    const rng=stream(id,shock,trial),state=coords.map(c=>c.base)
    let changed,score,fail,path='',ss0,ss1,ss,min=Infinity,minFocal=Infinity
    for(let t=0;t<=plan.steps;t++){
      step(p,coords,state,t===0?shock:plan.step,rng)
      const shape=grow(p)
      if(shape.capped || shape.nodes.length!==base.nodes.length)throw Error('Unexpected site count')
      const a=audit(shape).crab,point=vector(shape)
      if(!Number.isFinite(a.score))throw Error('Invalid score')
      path+=a.pass?'1':'0'
      ss=squared(v,point)
      minFocal=Math.min(minFocal,id===plan.focal?ss:squared(focalVector,point))
      if(!t){
        changed=+!sameShape(base,shape)
        score=a.score.toFixed(8)
        fail=failures(a)
        ss0=ss
      }else{
        if(t===1)ss1=ss
        min=Math.min(min,ss)
      }
    }
    lines.push([id,shock,trial,changed,score,fail,path,ss0,ss1,ss,min,minFocal].join(','))
  }
  return lines.join('\n')+'\n'
}

// Direct interventions separate the effect of each switch and coordinate.
export function probes(data){
  const p=program(plan.focal),base=grow(p),out=[]
  const add=(kind,field,size,id,t)=>{
    if(t.capped)throw Error('Capped intervention')
    const a=audit(t).crab
    out.push([kind,field,size,id,+!sameShape(base,t),distance(squared(vector(t),data.start.v)),
      +a.pass,a.score,...a.parts].join(','))
  }
  for(let k=0;k<mechanisms.length;k++){
    const id=((p.id-1)^(1<<k))+1
    data.replay(id)
    add('switch',mechanisms[k],null,id,grow(program(id)))
  }
  for(const c of coordinates(p)){
    for(const shock of plan.shocks)for(const sign of [-1,1]){
      const q=program(p.id),size=shock*sign
      q.rules[c.i][c.key]=c.decode(bound(c.base+size/1000,c.wrap))
      add('coordinate',c.i+'.'+c.key,size,null,grow(q))
    }
  }
  return 'kind,field,offset_per_mille,variant,changed,distance,pass,score,mirror,breadth,body,pairs,roots,front\n'+out.join('\n')+'\n'
}
