import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
import {plan,distance,columns,coordinates,vector,squared,stream,step} from './protocol.mjs'
import {program,grow} from '../paired/grammar.mjs'
import {audit} from '../paired/audit.mjs'

const count=(rows,f)=>rows.reduce((n,r)=>n+Number(f(r)),0)
const mean=(rows,f)=>rows.length?rows.reduce((s,r)=>s+f(r),0)/rows.length:null
export const read=name=>readFileSync(new URL(name,import.meta.url))
export const round=x=>typeof x==='number'?+x.toFixed(7):x

// Sampling precision within a fixed start and disturbance size only.
export function wilson(k,n){
  if(!n)return null
  const z=1.959963984540054,p=k/n
  const center=(k+z*z/2)/(n+z*z)
  const half=z*Math.sqrt(n*p*(1-p)+z*z/4)/(n+z*z)
  return [Math.max(0,center-half),Math.min(1,center+half)]
}

export function paths(data){
  const lines=gunzipSync(read('paths.csv.gz')).toString().trimEnd().split('\n')
  assert.equal(lines.shift(),columns.join(','))
  const known=new Set(data.controls),batches=new Map()
  for(const line of lines){
    const cells=line.split(',')
    assert.equal(cells.length,columns.length)
    const [id,shock,trial,changed,score,,,s0,s1,s32,minimum,focal]=cells.map(Number)
    const [fail,path]=cells.slice(5,7)
    assert.ok(id===plan.focal||known.has(id))
    assert.ok(plan.shocks.includes(shock))
    assert.ok(changed===0||changed===1)
    assert.ok(score>=0 && score<=1 && /^[01]{7}$/.test(fail))
    assert.ok(/^[01]+$/.test(path) && path.length===plan.steps+1)
    assert.equal(fail.includes('1'),path[0]==='0')
    for(const s of [s0,s1,s32,minimum,focal])assert.ok(Number.isInteger(s) && s>=0 && s<=16*255**2)
    assert.ok(minimum<=Math.min(s1,s32))
    if(id===plan.focal)assert.equal(focal,Math.min(minimum,s0))
    const key=id+'/'+shock
    if(!batches.has(key))batches.set(key,[])
    const rows=batches.get(key)
    assert.equal(trial,rows.length)
    rows.push({id,shock,trial,changed,score,fail,path,d0:distance(s0),d1:distance(s1),
      end:distance(s32),min:distance(minimum),focal:distance(focal)})
  }
  assert.equal(batches.size,(1+known.size)*plan.shocks.length)
  for(const rows of batches.values()){
    assert.equal(rows.length,rows[0].id===plan.focal?plan.focalTrials:plan.controlTrials)
  }
  return [...batches.values()]
}

export function screen(rows){
  const lost=rows.filter(r=>r.path[0]==='0')
  const returns=lost.filter(r=>r.path.includes('1'))
  return {
    n:rows.length,unchanged:count(rows,r=>!r.changed),initialPass:rows.length-lost.length,
    failures:Array.from({length:7},(_,i)=>count(lost,r=>r.fail[i]==='1')),
    lost:lost.length,returned:returns.length,atEnd:count(lost,r=>r.path.endsWith('1')),
    lastEight:count(lost,r=>r.path.endsWith('1'.repeat(plan.lastSteps))),
    alwaysPass:count(rows,r=>!r.path.includes('0')),
    firstReturns:Array.from({length:plan.steps},(_,t)=>count(returns,r=>r.path.indexOf('1')===t+1)),
    passingAfterLoss:Array.from({length:plan.steps},(_,t)=>count(lost,r=>r.path[t+1]==='1'))
  }
}

export function recurrence(rows,radius){
  const out=rows.filter(r=>r.d0>radius)
  return {radius,outside:out.length,returned:count(out,r=>r.min<=radius),
    atEnd:count(out,r=>r.end<=radius),delta1:mean(out,r=>r.d1-r.d0),delta32:mean(out,r=>r.end-r.d0)}
}

export function shell(rows){
  const near=rows.filter(r=>r.d0>plan.primary && r.d0<=plan.shellUpper)
  const delta32=mean(near,r=>r.end-r.d0)
  const se32=near.length<2?null:Math.sqrt(mean(near,r=>(r.end-r.d0-delta32)**2)/(near.length-1))
  return {n:near.length,returned:count(near,r=>r.min<=plan.primary),
    atEnd:count(near,r=>r.end<=plan.primary),d0:mean(near,r=>r.d0),
    delta1:mean(near,r=>r.d1-r.d0),delta32,se32}
}

function distribution(sets){
  const x=sets.map(shell).filter(r=>r.n>0)
  const median=f=>{
    const y=x.map(f).sort((a,b)=>a-b)
    return y.length?(y[(y.length-1)>>1]+y[y.length>>1])/2:null
  }
  return {controls:x.length,medianN:median(r=>r.n),medianReturn:median(r=>r.returned/r.n),
    medianEnd:median(r=>r.atEnd/r.n),medianDelta1:median(r=>r.delta1),medianDelta32:median(r=>r.delta32)}
}

// The minimum distance and pass series alone cannot establish simultaneity.
// Replay every possible joint recovery after losing BOTH tests at step zero.
export function jointRecovery(rows,reference){
  const outside=rows.filter(r=>r.path[0]==='0' && r.d0>plan.primary)
  const cases=outside.filter(r=>r.path.includes('1')).map(r=>{
    const p=program(r.id),coords=coordinates(p),state=coords.map(c=>c.base)
    const rng=stream(r.id,r.shock,r.trial),distances=[]
    let pass='',joint=''
    for(let t=0;t<=plan.steps;t++){
      step(p,coords,state,t===0?r.shock:plan.step,rng)
      const trace=grow(p),d=distance(squared(vector(trace),reference))
      assert.ok(!trace.capped)
      const a=audit(trace).crab
      distances.push(d)
      pass+=a.pass?'1':'0'
      joint+=a.pass && d<=plan.primary?'1':'0'
    }
    assert.equal(pass,r.path)
    assert.equal(distances[0],r.d0)
    assert.equal(distances[1],r.d1)
    assert.equal(distances.at(-1),r.end)
    assert.equal(Math.min(...distances.slice(1)),r.min)
    return {shock:r.shock,trial:r.trial,pass,joint,distances}
  })
  const header=['shock_per_mille','trial','pass','joint',...Array.from({length:plan.steps+1},(_,t)=>'distance'+t)]
  const csv=[header.join(','),...cases.map(c=>[c.shock,c.trial,c.pass,c.joint,...c.distances.map(round)].join(','))].join('\n')+'\n'
  const counts=series=>({
    ever:count(cases,c=>c[series].includes('1')),
    atEnd:count(cases,c=>c[series].endsWith('1')),
    lastEight:count(cases,c=>c[series].endsWith('1'.repeat(plan.lastSteps)))
  })
  return {csv,summary:{outsideAndFailed:outside.length,crab:counts('pass'),both:counts('joint')}}
}

export function summarize(data,batches){
  const rows=batches.flat(),focus=rows.filter(r=>r.id===plan.focal),other=rows.filter(r=>r.id!==plan.focal)
  const one=(a,b)=>({
    crab:screen(a),
    distances:plan.radii.map(r=>recurrence(a,r)),
    shell:shell(a),controlShell:shell(b.flat()),controlMedians:distribution(b),
    controls:{n:b.flat().length,crabVisits:count(b.flat(),r=>r.path.includes('1')),
      focalVisits:count(b.flat(),r=>r.focal<=plan.primary)}
  })
  const controls=data.controls.map(id=>other.filter(r=>r.id===id))
  const joint=jointRecovery(focus,data.start.v)
  const byShock=plan.shocks.map(shock=>{
    const stats=one(focus.filter(r=>r.shock===shock),controls.map(rs=>rs.filter(r=>r.shock===shock)))
    const c=stats.crab
    const wilson95={initialPass:wilson(c.initialPass,c.n),returned:wilson(c.returned,c.lost),
      atEnd:wilson(c.atEnd,c.lost),lastEight:wilson(c.lastEight,c.lost)}
    return {shock,...stats,wilson95}
  })
  const result={blind:data.blind,comparison:data.comparison,plan,
    baseline:data.replay(plan.focal),controls:data.controls,
    trajectories:rows.length,measurements:rows.length*(1+plan.steps),
    unchanged:count(rows,r=>!r.changed),byShock,pooled:one(focus,controls),jointRecovery:joint.summary}
  const detail=batches.map(batch=>{
    const {id,shock}=batch[0],p=program(id),a=data.replay(id),s=shell(batch)
    const c=recurrence(batch,plan.primary)
    return [id,shock,a.sites,coordinates(p).length,a.score,batch.length,
      count(batch,r=>r.path.startsWith('1')),count(batch,r=>r.path.includes('1')),
      count(batch,r=>r.focal<=plan.primary),c.outside,c.returned,c.atEnd,
      s.n,s.returned,s.atEnd,s.d0,s.delta1,s.delta32].map(round).join(',')
  })
  return {result,returns:joint.csv,detail:'id,shock_per_mille,sites,dimensions,base_score,n,pass0,ever_pass,near_focal,outside,returned,end_inside,shell_n,shell_returned,shell_end_inside,shell_mean_d0,shell_delta1,shell_delta32\n'+detail.join('\n')+'\n'}
}
