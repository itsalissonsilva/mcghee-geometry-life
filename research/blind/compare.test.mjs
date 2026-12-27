import assert from 'node:assert/strict'
import {gunzipSync} from 'node:zlib'
import {checkArchive,read} from './files.mjs'
import {decode,distance} from './measure.mjs'
import {references} from './reveal.mjs'

const meta=checkArchive()
for(const stage of ['screen','extended']){
  const {count,cap}=meta[stage]
  const targets=references(cap)
  assert.equal(new Set(targets.map(x=>x.id)).size,9)
  for(const target of targets){
    assert.ok(target.n<=cap&&target.n>1)
    assert.equal(target.trace.nodes[0].parent,-1)
    for(let i=1;i<target.n;i++){
      const a=target.trace.nodes[i]
      assert.ok(a.parent>=0&&a.parent<i)
    }
    for(const [i,j] of target.trace.links)assert.ok(i>=0&&i<target.n&&j>=0&&j<target.n)
    assert.equal(distance(target.v,target.v),0)
    assert.ok(target.v.every(x=>x>=0&&x<=1))
  }
  const buf=gunzipSync(read('archive/'+stage+'.gz'))
  const all=new Uint16Array(buf.buffer,buf.byteOffset,buf.byteLength/2)
  const best=new Float64Array(targets.length).fill(Infinity)
  for(let i=0;i<count;i++){
    const p=decode(all,i)
    for(let j=0;j<targets.length;j++){
      const d=distance(p.v,targets[j].v)
      assert.ok(d>=0&&d<=1)
      best[j]=Math.min(best[j],d)
    }
  }
  assert.ok(best.every(Number.isFinite))
  console.log(stage,'checked',count*targets.length,'distances')
}
assert.equal(checkArchive().seal,meta.seal)
