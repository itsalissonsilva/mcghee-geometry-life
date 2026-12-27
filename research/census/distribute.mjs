import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {strict as assert} from 'node:assert'

const here = name=>new URL(name, import.meta.url)
const read = name=>JSON.parse(readFileSync(here(name)))
const {version,total}=read('runs/geometry-input.json')
const census=read('census.json')
assert.equal(version,census.version)
assert.equal(total,census.counts.canonical)
const groups=readFileSync(here('runs/groups.bin'))
assert.equal(groups.length,total*4)
const freq = new Uint32Array(total+1)
const packed = Buffer.alloc(3*total)
const root = id => groups.readUInt32LE((id-1)*4)&0xffffff
for (let id=1;id<=total;id++) {
  const r=root(id)
  if (r<1||r>id||root(r)!==r||groups[id*4-1]>=24) throw Error('Invalid program '+id)
  freq[r]++
  // Three byte planes compress repeated distances to the first generator.
  const diff=id-r
  packed[id-1]=diff&255
  packed[id-1+total]=(diff>>8)&255
  packed[id-1+total*2]=diff>>16
}
let unique=0, seed=740723
const histogram=new Map()
for(let i=1;i<=total;i++) if(freq[i]){
  unique++
  const k=freq[i]
  if(!histogram.has(k))histogram.set(k,[k,0])
  const bin=histogram.get(k), n=++bin[1]
  if(n<=8)bin.push(i)
  else{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const slot=Math.floor(n*seed/4294967296)
    if(slot<8)bin[2+slot]=i
  }
}
const bins=[...histogram.values()].sort(([a],[b])=>a-b)
assert.equal(bins.reduce((v,b)=>v+b[1]*b[0],0),total)
assert.equal(bins.reduce((v,b)=>v+b[1],0),unique)
const ids=[368,63,6847286,5417183,10470009,11414940,...census.records.groups.flat()]
const samples=Object.fromEntries(ids.map(i=>[i,freq[root(i)]]))
console.log({version,total,unique,average:total/unique,binCount:bins.length,samples})
console.log('Most frequent classes',bins.slice().sort((a,b)=>b[1]-a[1]).slice(0,15).map(b=>b.slice(0,2)))
console.log('Largest multiplicities',bins.slice(-10))
writeFileSync(here('geometry.json'),JSON.stringify({version,total,unique,bins,samples})+'\n')
const csv=['programs_per_geometry,geometries,programs',...bins.map(([k,n])=>[k,n,k*n].join(','))].join('\n')+'\n'
writeFileSync(here('multiplicity.csv'),csv)
const index=gzipSync(packed,{level:7})
console.log('Index size in bytes',index.length)
writeFileSync(here('runs/membership.bin.gz'),index)
