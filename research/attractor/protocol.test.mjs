import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {program,grow} from '../paired/grammar.mjs'
import {plan,archive,coordinates,step,bound,stream,probes,batch,sameShape,distance,squared} from './protocol.mjs'
import {screen,shell,recurrence,read,wilson} from './summary.mjs'

const data=archive()
test('Reproduce the single pass and the complete control set from the sealed inputs',()=>{
  const r=data.replay(plan.focal),q=program(plan.focal)
  assert.equal(r.pass,true)
  assert.equal(r.cluster,14)
  assert.equal(r.sites,29)
  assert.equal(r.score.toFixed(6),'0.882957')
  assert.equal(data.controls.length,35)
  const draws=new Set([q.draw])
  for(const id of data.controls){
    const a=data.replay(id),p=program(id)
    assert.equal(a.pass,false)
    assert.equal(a.cluster,r.cluster)
    assert.ok(Math.abs(a.sites-r.sites)<=5)
    assert.equal(q.mask,p.mask)
    assert.equal(q.rules.length,p.rules.length)
    assert.ok(!draws.has(p.draw))
    draws.add(p.draw)
  }
})

test('Perturbation respects the sampling ranges, point masses and fixed site layout',()=>{
  assert.ok(Math.abs(bound(1.05,false)-.95)<1e-12)
  assert.equal(bound(-.05,false),.05)
  assert.equal(bound(-.05,true),.95)
  assert.ok(Math.abs(bound(1.05,true)-.05)<1e-12)
  for(const id of [plan.focal,...data.controls]){
    const p=program(id),coords=coordinates(p),state=coords.map(c=>c.base)
    const rng=stream(id,100,2),base=grow(p)
    for(const c of coords)assert.ok(Math.abs(c.decode(c.base)-p.rules[c.i][c.key])<1e-12)
    step(p,coords,state,0,rng)
    for(let i=0;i<100;i++){
      step(p,coords,state,100,rng)
      for(const u of state)assert.ok(u>=0&&u<=1)
    }
    assert.deepEqual(coordinates(p).map(c=>[c.i,c.key]),coords.map(c=>[c.i,c.key]))
    assert.equal(p.rules[0].twist,0)
    assert.equal(p.rules[0].radius,program(id).rules[0].radius)
    const moved=grow(p)
    assert.equal(moved.capped,false)
    assert.deepEqual(moved.nodes.map(n=>n.parent),base.nodes.map(n=>n.parent))
    assert.equal(sameShape(base,moved),false)
  }
  assert.equal(coordinates(program(plan.focal)).length,27)
})

test('A stay, a visit, a late return and sustained recovery have different denominators',()=>{
  const loss='0'.repeat(33)
  const rows=['1'.repeat(33),loss,'01'+loss.slice(2),loss.slice(1)+'1',loss.slice(8)+'1'.repeat(8)]
    .map(path=>({path,changed:1,fail:path[0]==='1'?'0000000':'0010000'}))
  const a=screen(rows)
  assert.equal(a.initialPass,1)
  assert.equal(a.lost,4)
  assert.equal(a.returned,3)
  assert.equal(a.atEnd,2)
  assert.equal(a.lastEight,1)
  assert.equal(a.passingAfterLoss[0],1)
  assert.equal(a.firstReturns[31],1)
  assert.equal(a.firstReturns.reduce((x,y)=>x+y),a.returned)
  assert.equal(a.failures[2],4)
  assert.equal(screen([rows[0]]).lost,0)
})

test('RMS units, boundary inclusion and signed drift',()=>{
  assert.equal(distance(squared(Array(16).fill(0),Array(16).fill(255))),1)
  const rows=[{d0:.05,d1:0,end:0,min:0},{d0:.06,d1:.05,end:.08,min:.05},
    {d0:.075,d1:.08,end:.05,min:.05},{d0:.1,d1:.1,end:.1,min:.1}]
  const a=shell(rows),b=recurrence(rows,.05)
  assert.equal(a.n,2)
  assert.equal(a.returned,2)
  assert.equal(a.atEnd,1)
  assert.ok(a.delta1<0&&a.delta32<0)
  assert.equal(b.outside,3)
  assert.equal(b.returned,2)
  assert.equal(b.atEnd,1)
  assert.equal(shell([]).delta32,null)
  assert.equal(wilson(0,0),null)
  assert.ok(Math.abs(wilson(0,10)[1]-.277533)<.000001)
  assert.ok(Math.abs(wilson(5,10)[0]-.236593)<.000001)
})

test('Switch and coordinate interventions all change the focal geometry',()=>{
  const csv=probes(data)
  assert.equal(read('probes.csv').toString(),csv)
  const rows=csv.trim().split('\n').slice(1).map(s=>s.split(','))
  assert.equal(rows.length,4+27*8)
  assert.ok(rows.every(r=>r[4]==='1'))
  assert.ok(rows.slice(0,4).every(r=>r[6]==='0'))
  assert.ok(+rows[3][7]>.8 && +rows[3][10]<.11)
})

test('Replay two complete walks for every start and amplitude, independent of worker order',()=>{
  const saved=gunzipSync(read('paths.csv.gz')).toString().trimEnd().split('\n').slice(1)
  const early=saved.filter(r=>+r.split(',',3)[2]<2)
  const replay=[]
  for(const id of [plan.focal,...data.controls])for(const shock of plan.shocks){
    replay.push(batch({id,shock,trials:2,focalVector:data.start.v}))
  }
  assert.equal(replay.join(''),early.join('\n')+'\n')
})

test('Joint recovery requires both observations at the same step',()=>{
  const counts=JSON.parse(read('results.json')).jointRecovery
  const paths=gunzipSync(read('paths.csv.gz')).toString().trimEnd().split('\n').slice(1)
  const eligible=paths.map(r=>r.split(',')).filter(r=>+r[0]===plan.focal && r[6][0]==='0' && distance(+r[7])>plan.primary)
  assert.equal(eligible.length,counts.outsideAndFailed)
  const returned=eligible.filter(r=>r[6].includes('1'))
  const rows=read('returns.csv').toString().trimEnd().split('\n').slice(1).map(s=>s.split(','))
  assert.equal(rows.length,returned.length)
  for(const [i,[shock,trial,pass,joint,...d]] of rows.entries()){
    assert.deepEqual([shock,trial,pass],[returned[i][1],returned[i][2],returned[i][6]])
    assert.equal(d.length,plan.steps+1)
    assert.equal(joint,d.map((v,t)=>+(+v<=plan.primary && pass[t]==='1')).join(''))
  }
  for(const [key,column] of [['crab',2],['both',3]]){
    assert.equal(rows.filter(r=>r[column].includes('1')).length,counts[key].ever)
    assert.equal(rows.filter(r=>r[column].endsWith('1')).length,counts[key].atEnd)
    assert.equal(rows.filter(r=>r[column].endsWith('1'.repeat(plan.lastSteps))).length,counts[key].lastEight)
  }
})
