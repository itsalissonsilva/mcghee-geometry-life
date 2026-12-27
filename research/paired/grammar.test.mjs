import {test} from 'node:test'
import assert from 'node:assert/strict'
import {count,program,grow,cap} from './grammar.mjs'
import {traitsOf,traits} from './traits.mjs'

test('The mask has no effect on the underlying rules',()=>{
  for(const i of [1,497,1441,count-15]){
    const p=program(i)
    for(let j=0;j<16;j++){
      const q=program(i+j)
      assert.deepEqual(p.rules,q.rules)
      assert.equal(p.draw,q.draw)
      assert.equal(q.mask,j)
    }
  }
  for(const id of [0,count+1,.5,NaN])assert.throws(()=>program(id))
})
test('Reflection is inherited by every descendant',()=>{
  let deep=false
  for(let i=2;i<=4000;i+=16){
    const {nodes,capped}=grow(program(i))
    assert.ok(!capped)
    for(const n of nodes){
      if(n.level===3)deep=true
      const [x,y,z]=n.p
      assert.ok(nodes.some(m=>m.r===n.r&&m.t===n.t&&m.level===n.level&&
        Math.hypot(x+m.p[0],y-m.p[1],z-m.p[2])<1e-10))
    }
  }
  assert.ok(deep)
})
test('Paired draws change spacing, regional growth and volume contacts independently',()=>{
  let repeats=0,regional=0,joins=0,caps=0
  for(let i=1;i<2400;i+=16){
    const base=grow(program(i)),repeat=grow(program(i+2)),zones=grow(program(i+4))
    if(repeat.nodes.length>base.nodes.length)repeats++
    if(zones.nodes.some((n,j)=>base.nodes[j]?.r!==n.r))regional++
    const a=grow(program(i+7)),b=grow(program(i+15))
    assert.deepEqual(a.nodes.map(n=>n.p),b.nodes.map(n=>n.p))
    assert.equal(a.links.length,0)
    assert.ok(b.nodes.every((n,j)=>n.r>=a.nodes[j].r&&n.parent<j&&n.t>=0&&n.t<=1))
    for(const [u,v] of b.links){
      const p=b.nodes[u],q=b.nodes[v]
      assert.notEqual(p.axis,q.axis)
      assert.ok(Math.hypot(...p.p.map((x,j)=>x-q.p[j]))<p.r+q.r)
      joins++
    }
    assert.ok(b.nodes.length<=cap)
    if(b.capped)caps++
    const values=traitsOf(b)
    assert.equal(values.length,traits.length)
    assert.ok(values.every(v=>v>=0&&v<=1))
  }
  assert.ok(repeats&&regional&&joins&&caps)
})
