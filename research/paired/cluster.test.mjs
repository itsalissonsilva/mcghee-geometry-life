import assert from 'node:assert/strict'
import {cluster} from './cluster.mjs'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`)
const matrix=Float32Array.of(.5,.5,0,0,1,.9,.95,1,.02,.04,.99,.99,.9,.94,.01,0)
const saved=matrix.slice()
const result=cluster(matrix,2,{k:3})
const {labels,groups,diagnostics}=result
assert.deepEqual(result,cluster(matrix,2,{k:3}))
assert.deepEqual(matrix,saved)
assert.deepEqual(groups.map(g=>g.size),[4,3,1])
assert.ok(diagnostics.converged)
assert.ok(diagnostics.explained>.9&&diagnostics.explained<=1)
assert.deepEqual(Array.from(labels),[2,1,0,0,1,0,0,1])

// Check the fast centroid formulas against explicit pairwise distances.
const rows=Array.from(labels,(_,i)=>[matrix[2*i],matrix[2*i+1]])
const d2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2
const avg=arr=>arr.reduce((a,b)=>a+b,0)/arr.length
const members=c=>rows.map((_,i)=>i).filter(i=>labels[i]===c)
const means=rows.map(row=>groups.map(g=>avg(members(g.index).map(i=>d2(row,rows[i])))))
const scores=rows.map((row,i)=>{
  const own=members(labels[i]).filter(j=>j!==i)
  if(!own.length)return 0
  const a=avg(own.map(j=>d2(row,rows[j])))
  const b=Math.min(...means[i].filter((_,j)=>j!==labels[i]))
  return (b-a)/Math.max(a,b)
})
for(const g of groups){
  const ids=members(g.index)
  assert.equal(labels[g.medoid],g.index)
  close(means[g.medoid][g.index],Math.min(...ids.map(i=>means[i][g.index])))
  close(g.silhouetteSq,avg(ids.map(i=>scores[i])))
  close(g.rms,Math.sqrt(avg(ids.map(i=>d2(rows[i],g.center)))/2))
}
close(diagnostics.silhouetteSq,avg(scores))
close(diagnostics.rms,Math.sqrt(avg(rows.map((r,i)=>d2(r,groups[labels[i]].center)))/2))

const duplicate=cluster(new Float32Array(30).fill(.2),3)
assert.equal(duplicate.groups.length,1)
assert.equal(duplicate.groups[0].medoid,0)
assert.equal(duplicate.diagnostics.silhouetteSq,0)
assert.equal(duplicate.diagnostics.rms,0)
const few=cluster(Float32Array.of(0,1,1,0,.5),1)
assert.equal(few.groups.length,3)
assert.equal(few.diagnostics.silhouetteSq,.8)
assert.equal(few.diagnostics.explained,1)
assert.equal(cluster(matrix,2,{k:1}).diagnostics.silhouetteSq,0)
assert.equal(cluster(matrix,2,{maxIterations:1}).diagnostics.converged,false)
for(const bad of [NaN,Infinity,-1,1.001])assert.throws(()=>cluster(Float32Array.of(bad),1),RangeError)
for(const dim of [-1,0,3,.5,NaN])assert.throws(()=>cluster(matrix,dim),RangeError)
for(const k of [0,256,-1,1.5])assert.throws(()=>cluster(matrix,2,{k}),RangeError)
assert.throws(()=>cluster(new Float32Array(),1),RangeError)
assert.throws(()=>cluster([],1),TypeError)

// An optional timing check exercises the same code on a larger synthetic matrix.
if(process.argv.includes('--benchmark')){
  const n=299008,d=16,traits=new Float32Array(n*d)
  let x=12345678
  for(let i=0;i<n;i++){
    const group=i%16
    for(let j=0;j<d;j++){
      x=(Math.imul(x,1664525)+1013904223)>>>0
      traits[i*d+j]=((group>>(j%4))&1)*.35+.65*x/2**32
    }
  }
  console.time('Full fit')
  const fit=cluster(traits,d)
  console.timeEnd('Full fit')
  console.log(fit.diagnostics)
  assert.equal(fit.groups.reduce((a,g)=>a+g.size,0),n)
  assert.equal(fit.groups.length,16)
  assert.ok(fit.diagnostics.converged)
}
console.log('Clustering checks passed.')
