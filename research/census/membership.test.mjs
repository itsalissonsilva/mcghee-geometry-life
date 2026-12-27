import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {decodeMembership,membersOf,matchingPose} from './membership.mjs'
import {replay} from './replay.mjs'
import {ROT} from './grammar.mjs'

const path=file=>new URL(file,import.meta.url)
const data=JSON.parse(readFileSync(path('census.json')))
const shapes=JSON.parse(readFileSync(path('geometry.json')))
const links=decodeMembership(gunzipSync(readFileSync(path('../../dist/research/membership.bin'))),shapes.total,shapes.unique)
test('All browser groups reproduce the complete frequency distribution',()=>{
  const seen=new Uint8Array(links.length)
  const raw=existsSync(path('runs/groups.bin'))?readFileSync(path('runs/groups.bin')):null
  const freq=new Map()
  let unique=0,total=0
  for(let root=1;root<links.length;root++)if(!seen[root]){
    unique++
    let k=0,j=root
    do {
      if(!j||seen[j])assert.fail('Program is missing or appears twice')
      if(raw&&(raw.readUInt32LE(4*(j-1))&0xffffff)!==root)assert.fail('Inconsistent index for program '+j)
      seen[j]=1
      k++
      total++
      j=links[j]
    }while(j!==root)
    freq.set(k,(freq.get(k)||0)+1)
  }
  assert.equal(unique,2683221)
  assert.equal(total,11456806)
  assert.deepEqual([...freq].sort((a,b)=>a[0]-b[0]),shapes.bins.map(b=>b.slice(0,2)))
  assert.equal(shapes.bins.reduce((s,[k,n])=>s+k*n,0),total)
  assert.equal(shapes.bins.reduce((s,[,n])=>s+n,0),unique)
  assert.equal(shapes.version,data.version)
  assert.equal(shapes.total,total)
  assert.equal(shapes.unique,unique)
  assert.equal(shapes.bins.find(([k])=>k===4)[1],2193622)
})

test('Every plotted example has the displayed multiplicity and a matching pose',()=>{
  for(const [k,n,...ids] of shapes.bins){
    assert.equal(new Set(ids).size,Math.min(8,n))
    for(const id of ids){
      const members=membersOf(links,id)
      assert.equal(id,members[0])
      assert.equal(k,members.length)
    }
    const first=ids[0]
    matchingPose(replay(data,first).edges,replay(data,links[first]).edges,ROT)
  }
  for(const [id,k] of Object.entries(shapes.samples))assert.equal(membersOf(links,+id).length,k)
  const [a,b]=data.records.groups
  assert.throws(()=>matchingPose(replay(data,a[0]).edges,replay(data,b[0]).edges,ROT))
})

test('The most frequent rooted geometry is the unit cube',()=>{
  assert.deepEqual(shapes.bins.at(-1),[15770,1,109])
  const cube=replay(data,109)
  const snap=cube.snapshots.at(-1)
  assert.deepEqual([snap.sites,snap.lines],[8,12])
  assert.ok(cube.edges.every(edge=>edge.slice(0,6).every(x=>x===0||x===1)))
})
