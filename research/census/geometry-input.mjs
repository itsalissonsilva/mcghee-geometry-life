import {readFileSync,writeFileSync,renameSync,openSync,closeSync,writeSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {structures,enumerate,ROT,MUL} from './grammar.mjs'
import {STRIDE,DEPTH} from './measure.mjs'
import {counts} from './counts.mjs'

const path = name=>new URL('runs/'+name,import.meta.url)
const census=JSON.parse(readFileSync(new URL('census.json',import.meta.url)))
const m=JSON.parse(readFileSync(path('manifest.json')))
const list=structures()
assert.deepEqual(counts(list),m.expected)
assert.equal(m.version,census.version)
assert.equal(m.stride,STRIDE)
assert.equal(m.depth,DEPTH)
assert.equal(DEPTH,8)
assert.equal(list.length,188)
const tmp=path('geometry-input.tmp')
const out=openSync(tmp,'w')
const write=bytes=>assert.equal(writeSync(out,bytes),bytes.length)
const fill=row=>[...row,...Array(4-row.length).fill(0)]
write(Buffer.from([...ROT.flat(),...MUL.flat()]))
for (const s of list) write(Buffer.from([...fill(s.arity),...fill(s.targets)]))
let total=0
for(const [i,s] of list.entries()){
  const {seen,sha256}=m.results[i]
  const data=gunzipSync(readFileSync(path(m.version+'/'+i+'.bin.gz')))
  assert.equal(data.length,STRIDE*seen)
  assert.equal(createHash('sha256').update(data).digest('hex'),sha256)
  assert.equal(census.byStructure[i].first,total+1)
  assert.equal(census.byStructure[i].seen,seen)
  // Nine bytes per ID. The Rust pass regenerates all coordinates from
  // the grammar and checks final sites, dimension and segments for every ID.
  const bytes=Buffer.alloc(seen*9)
  let j=0
  enumerate(s,(d,r,w)=>{
    const end=(j+1)*STRIDE, p=j*9
    bytes[p]=i
    for(let k=0;k<s.e;k++)bytes[p+1+k]=24*d[k]+r[k]
    bytes.writeUInt32LE(data.readUInt32LE(end-5),p+5)
    if(data[end-1]!==w)throw new Error('Incorrect orbit at '+(total+j+1))
    j++
  })
  assert.equal(j,seen)
  total+=j
  write(bytes)
}
closeSync(out)
assert.equal(total,m.expected.canonical)
renameSync(tmp,path('geometry-input.bin'))
writeFileSync(path('geometry-input.json'),JSON.stringify({version:m.version,total}))
console.log('Verified the archive and encoded',total,'growth programs')
