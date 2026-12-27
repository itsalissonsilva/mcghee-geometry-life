import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {examples,observe} from './benchmarks.mjs'
import {apply,times,add,mul,turn,unit,I} from './motion.mjs'
import {grow} from './grammar.mjs'
import {geometry} from './render.mjs'
import {crop,solve} from './fit.mjs'
import {score} from './evaluate.mjs'
import {compare} from './traits.mjs'

const copy=value=>JSON.parse(JSON.stringify(value))
const cutoff=.64
const fitTrace=(trace,cut=cutoff)=>solve(crop(trace,cut)).program
const forecast=(trace,model,cut=cutoff)=>score(trace,grow(copy(model)),cut)
function perfect(trace,model){
  const {sites,links}=forecast(trace,model)
  assert.equal(sites.f1,1)
  if(links.actual+links.generated)assert.equal(links.f1,1)
  return [sites.hits,links.hits]
}

for(const name of ['fit.mjs','grammar.mjs','motion.mjs']){
  const src=readFileSync(new URL(name,import.meta.url),'utf8')
  assert.doesNotMatch(src,/benchmarks|plant|shell|bryo|profile|observe\(/i)
}
for(const {id,variants} of examples)for(const [i,v] of variants.entries()){
  const ref=observe(id,i),train=crop(ref,cutoff)
  assert.deepEqual(Object.keys(train.nodes[0]).sort(),['F','p','parent','r','t'])
  assert.ok(train.nodes.every(node=>node.t<=cutoff))
  const program=solve(train).program
  assert.deepEqual(Object.keys(program).sort(),['rules','seed'])
  assert.ok(JSON.stringify(program).length<4096)
  assert.equal(grow(program,cutoff).nodes.length,train.nodes.length)
  const [n,b]=perfect(ref,program)
  const metrics=compare(id,ref,grow(program))
  for(const m of metrics)assert.ok(Math.abs(m.prediction-m.reference)<1e-8,m.label)
  const expected=id==='plant'?[2*v.angle,v.twist,.789]:id==='shell'?[64,v.w,v.d]:[72*v.pitch,v.lean,ref.nodes.length]
  expected.forEach((x,j)=>assert.ok(Math.abs(x-metrics[j].reference)<1e-8,metrics[j].label))
  const mesh=geometry(grow(program),ref.nodes[0].profile)
  assert.equal(mesh.edges.length+mesh.rings.length,ref.nodes.length+ref.links.length-(ref.nodes[0].profile?0:1))
  console.log(v.name,'matched',n,'unseen sites and',b,'crossbars')
  if(i!==0)continue

  // No information from the suffix, rendering choice or labels can reach the program.
  const spoiled=copy(ref)
  for(const a of spoiled.nodes){
    a.profile=!a.profile
    a.name='unrelated'
    if(a.t>cutoff){a.p=[999,888,777];a.r=77;a.F=I}
  }
  spoiled.links=spoiled.links.filter(([i,j])=>spoiled.nodes[i].t<=cutoff&&spoiled.nodes[j].t<=cutoff)
  assert.deepEqual(fitTrace(spoiled),program)
  assert.equal(forecast(spoiled,program).sites.hits,0)
  const rotated=copy(ref),R=turn(unit([3,-5,4]),.82)
  for(const a of rotated.nodes){
    a.p=add(mul(apply(R,a.p),1.37),[5,-2,9])
    a.r*=1.37
    a.F=times(R,a.F)
  }
  perfect(rotated,fitTrace(rotated))
}

// An independent control outside the gallery. At fixed times the steps
// alternate between two unrelated vectors, with two alternating radii.
const alternating={nodes:[],links:[]}
let p=[0,0,0]
for(let i=0;i<=30;i++){
  alternating.nodes.push({parent:i-1,p,r:i%2?.14:.11,F:I,t:i/30})
  p=add(p,i%2?[-.1,.6,.15]:[.7,.1,.2])
}
const separate=fitTrace(alternating)
assert.equal(separate.rules.length,2)
perfect(alternating,separate)

// Negative control. With less data a plausible midpoint can fork too soon.
const flat=observe('bryo',2)
const short=forecast(flat,fitTrace(flat,.5),.5)
assert.equal(short.sites.generated-short.sites.actual,192)
assert.equal(short.sites.hits,3168)
assert.equal(short.links.hits,647)
assert.ok(short.sites.f1<.6)
console.log('Short observation',short.sites,short.links)
for(const {id} of examples){
  const fresh=observe(id,0,93671)
  const program=fitTrace(fresh)
  assert.notDeepEqual(program,fitTrace(observe(id)))
  const {sites,links}=forecast(fresh,program)
  assert.ok(Number.isFinite(sites.f1))
  console.log('New sample',id,sites.hits,'of',sites.actual,'sites,',links.hits,'of',links.actual,'links')
}
console.log('All checks passed')
