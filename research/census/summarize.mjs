import {readFileSync, writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {structures} from './grammar.mjs'
import {count, counts} from './counts.mjs'
import {STRIDE, DEPTH} from './measure.mjs'
import {classify} from './records.mjs'

const here = path => new URL(path, import.meta.url)
const list = structures()
const manifest = JSON.parse(readFileSync(here('runs/manifest.json')))
const {version, expected, results} = manifest
assert.deepEqual(counts(list),expected)
assert.equal(DEPTH,manifest.depth)
assert.equal(STRIDE,manifest.stride)
assert.equal(results.length,list.length)
const histogram = []
const byStructure = []
const depthTotals = Array(DEPTH).fill(0)
const data = Array(DEPTH * 4 * 4 * 512)
let total = 0, weight = 0, randomState = 11235813
const random = () => {
  randomState = (Math.imul(randomState,1664525)+1013904223) >>> 0
  return randomState / 4294967296
}
for (const [i, s] of list.entries()) {
  const {seen,sha256} = results[i]
  const bytes = gunzipSync(readFileSync(here('runs/'+version+'/'+i+'.bin.gz')))
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256)
  assert.equal(seen,count(s))
  assert.equal(bytes.length,STRIDE * seen)
  let segments = 0, siteSum = 0, maxSites = 0, maxId, trees = 0, localWeight = 0
  const first = total + 1
  for (let j = 0; j < bytes.length; j += STRIDE) {
    const id = ++total
    let sites = 0
    for (let d = 0; d < DEPTH; d++) {
      const a = bytes[j+2*d+1]
      const dim = a >> 1
      sites = bytes[j+2*d] + 256 * (a & 1)
      const key = ((d*4+s.n-1)*4+dim)*512+sites
      // One row per nonempty cell. Retain eight actual IDs for navigation.
      const bin = data[key] ??= [d+1,s.n,dim,sites,0]
      const size = ++bin[4]
      if (size <= 8) bin.push(id)
      else {
        const slot = Math.floor(random()*size)
        if (slot < 8) bin[5+slot] = id
      }
    }
    const lines = bytes[j+STRIDE-3] + 256*bytes[j+STRIDE-2]
    if (lines === sites-1) trees++
    segments += lines
    siteSum += sites
    if (sites > maxSites) {maxSites = sites; maxId = id}
    localWeight += bytes[j+STRIDE-1]
  }
  assert.equal(localWeight,results[i].weight)
  weight += localWeight
  byStructure.push({first,seen,segments,siteSum,maxSites,maxId,trees})
}
for (const bin of data) if (bin) {
  histogram.push(bin)
  depthTotals[bin[0]-1] += bin[4]
}
assert.equal(total,expected.canonical)
assert.equal(weight,expected.framed)
assert.ok(depthTotals.every(t=>t===total))
const output = {version, depth:DEPTH, counts:expected, byStructure, histogram}
output.records = classify(output)
console.log('Maximum occupancy',output.records)
writeFileSync(here('census.json'),JSON.stringify(output)+'\n')
console.log('Verified',results.length,'shards,',total,'programs,',histogram.length,'histogram cells.')
for(let d=1;d<=DEPTH;d++){
  const dims = [0,0,0,0]
  let sum=0,max=0,maxId
  for(const [depth,n,dim,sites,size,id] of histogram) if(depth===d){
    dims[dim]+=size
    sum+=sites*size
    if(sites>max) { max=sites;maxId=id }
  }
  console.log({d,dims,mean:sum/total,max,maxId})
}
console.log('Cycle-free geometries',byStructure.reduce((s,t)=>s+t.trees,0))
