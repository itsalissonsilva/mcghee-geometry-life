import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {raw,verify} from './files.mjs'
import {program,grow,count,cap,draws} from './grammar.mjs'
import {encode,stride,traits} from './traits.mjs'
import {audit} from './audit.mjs'

const m=verify(),s=verify('archive/comparisons.json')
assert.equal(m.seal,s.blind)
assert.equal(m.count,count)
assert.equal(m.draws,draws)
assert.deepEqual(m.traits,traits)
assert.equal(m.cap,cap)
assert.ok(m.diagnostics.converged)
const rows=gunzipSync(raw('archive/forms.gz')),buf=gunzipSync(raw('archive/scores.gz'))
assert.equal(rows.length,stride*count)
assert.equal(buf.length,4*count)
const n=m.groups.length
const sizes=Array(n).fill(0),caps=Array(16).fill(0)
const types=['crab','human'],byCluster=types.map(()=>Array(n).fill(0)),byMask=types.map(()=>Array(16).fill(0))
const best=[-1,-1],tops=[0,0],base=types.map(()=>new Set())
const recheck=new Set(m.groups.map(g=>g.medoid))
let sites=0
for(let i=0;i<count;i++){
  const k=i*stride,g=rows[k+1]
  sites+=1+rows[k]
  if(i%479===0)recheck.add(i+1)
  if(g===255){
    caps[i%16]++
    assert.equal(rows[k]+1,cap)
    assert.equal(buf.readUInt32LE(4*i),0)
    continue
  }
  assert.ok(g<n)
  sizes[g]++
  for(let t=0;t<2;t++){
    const value=buf.readUInt16LE(4*i+2*t)
    if(value>best[t]){best[t]=value;tops[t]=i+1}
    if(value&32768){
      byCluster[t][g]++
      byMask[t][i%16]++
      base[t].add(i>>4)
      for(let j=0;j<16;j++)recheck.add((i&~15)+j+1)
    }
  }
}
assert.equal(sites,m.sites)
assert.deepEqual(caps,m.capped)
assert.deepEqual(sizes,m.groups.map(g=>g.size))
assert.equal(sizes.reduce((a,b)=>a+b),m.complete)
for(const g of m.groups)assert.equal(rows[(g.medoid-1)*stride+1],g.index)
for(let t=0;t<2;t++){
  const r=s.results[types[t]]
  assert.deepEqual(r.byCluster,byCluster[t])
  assert.deepEqual(r.byMask,byMask[t])
  assert.equal(r.passes,byMask[t].reduce((a,b)=>a+b))
  assert.equal(r.basePrograms,base[t].size)
  assert.equal(r.top,tops[t])
  assert.equal(r.high,best[t]&32767)
}
const check=new Uint8Array(stride)
for(const id of recheck){
  const trace=grow(program(id)),k=(id-1)*stride
  encode(trace,check,0)
  assert.equal(check[1]===255,rows[k+1]===255)
  check[1]=rows[k+1]
  assert.ok(rows.subarray(k,k+stride).equals(check))
  if(trace.capped)continue
  const result=audit(trace)
  for(let t=0;t<2;t++){
    const {score,pass}=result[types[t]]
    assert.equal(buf.readUInt16LE(4*(id-1)+2*t),Math.round(32767*score)|(pass?32768:0))
  }
}
console.log('Validated',count,'stored records and',recheck.size,'independent replays')
