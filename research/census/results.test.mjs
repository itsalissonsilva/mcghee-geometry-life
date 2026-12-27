import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {replay} from './replay.mjs'
import {classify} from './records.mjs'
import {count,counts} from './counts.mjs'
import {structures} from './grammar.mjs'
const data = JSON.parse(readFileSync(new URL('census.json',import.meta.url)))

test('Each histogram covers all programs and each bin links to matching IDs', () => {
  const list = structures(), totals = Array(data.depth).fill(0)
  assert.deepEqual(data.counts,counts(list))
  let next = 1
  for(const [i,b] of data.byStructure.entries()){
    assert.equal(b.first,next)
    assert.equal(count(list[i]),b.seen)
    next+=b.seen
  }
  assert.equal(next,data.counts.canonical+1)
  for(const [d,n,dim,sites,size,...examples] of data.histogram){
    totals[d-1]+=size
    assert.equal(new Set(examples).size,Math.min(8,size))
    for(const id of examples){
      const p=replay(data,id), snapshot=p.snapshots[d-1]
      assert.deepEqual([p.n,snapshot.dim,snapshot.sites],[n,dim,sites])
    }
  }
  assert.ok(totals.every(t=>t===data.counts.canonical))
})

test('The eight maxima reproduce two mirror images at every generation',()=>{
  const result=classify(data)
  assert.deepEqual(result,data.records)
  assert.equal(result.max,433)
  assert.deepEqual(result.groups.map(g=>g.length),[4,4])
  assert.deepEqual(result.histories,result.groups)
  assert.deepEqual(result.partners,result.groups[1])
  assert.equal(Object.keys(result.poses).length,8)
  const ids=result.groups.flat()
  assert.deepEqual(ids.map(id=>replay(data,id).snapshots.at(-1).lines),Array(8).fill(496))
})
