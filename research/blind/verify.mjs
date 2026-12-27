import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {checkArchive,read,source} from './files.mjs'
import {sample,structures} from './sample.mjs'
import {grow} from '../recovery/grammar.mjs'
import {measure,encode,fields,decode,distance} from './measure.mjs'
import {controls,select} from './selection.mjs'
const m=checkArchive()
assert.equal(structures.length,73)
assert.equal(m.screen.count,73*4096)
for(const key of Object.keys(m.inputs)){
  assert.doesNotMatch(source(key),/benchmarks|observe\(|\.\/reveal|fit\.mjs|profile|bryozoan|ammonite/i)
}
const ids=JSON.parse(read('archive/ids.json'))
assert.equal(ids.length,3000)
assert.equal(new Set(ids).size,3000)
function verify(stage){
  const summary=m[stage],buf=gunzipSync(read('archive/'+stage+'.gz'))
  assert.equal(buf.byteLength,summary.count*fields*2)
  const all=new Uint16Array(buf.buffer,buf.byteOffset,buf.byteLength/2)
  const check=new Uint16Array(fields)
  let sites=0,capped=0,branched=0,linked=0,replayed=0
  for(let i=0;i<summary.count;i++){
    const id=stage==='screen'?i+1:ids[i]
    const a=decode(all,i,id)
    sites+=a.n;capped+=+a.capped;branched+=+(a.forks>0);linked+=+(a.links>0)
    assert.ok(a.n<=summary.cap&&a.n>=2&&a.forks*2<a.n&&a.links<a.n)
    if(a.capped)assert.ok(a.n>=summary.cap-1)
    if(stage==='extended'||i%4096===0||i%4096===4095||i%997===0){
      const replay=measure(grow(sample(id),1,summary.cap))
      encode(check,0,replay)
      assert.deepEqual(check,all.subarray(i*fields,(i+1)*fields),'Replay '+id)
      assert.ok(distance(a.v,replay.v)<=.5/65535+1e-12)
      replayed++
    }
  }
  assert.deepEqual({sites,capped,branched,linked,count:summary.count,cap:summary.cap},summary)
  console.log(stage,summary.count,'verified,',replayed,'replayed')
  return all
}
const screen=verify('screen')
const ctl=controls(m.screen.count,300)
const picked=select(screen,ctl,2700)
assert.deepEqual([...picked.ids,...ctl],ids)
assert.equal(picked.cells,m.cells)
const deep=verify('extended')
for(let i=0;i<ids.length;i++){
  const a=decode(screen,ids[i]-1),b=decode(deep,i,ids[i])
  assert.ok(!a.capped?distance(a.v,b.v)===0:b.n>a.n)
}
console.log('Archive verified',m.seal)
