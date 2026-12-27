import assert from 'node:assert/strict'
import {sample,structures} from './sample.mjs'
import {grow} from '../recovery/grammar.mjs'
import {I,dot,norm,cross} from '../recovery/motion.mjs'

assert.equal(structures.length,73)
assert.equal(new Set(structures.map(s=>JSON.stringify(s))).size,73)
assert.equal(structures.filter(s=>s.length===1).length,3)
for(const invalid of [0,-1,1.5,'4',299009,NaN])assert.throws(()=>sample(invalid),RangeError)

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10)
const sensors=new Set(),clocks=new Set()
let offsets=0,joins=0
for(const [index,structure] of structures.entries()){
  if(structure.length===2)assert.ok(structure[0].to.includes(1))
  for(const local of [0,2067,4095]){
    const id=index*4096+local+1
    const program=sample(id)
    assert.deepEqual(program,sample(id))
    assert.deepEqual(program.seed,{p:[0,0,0],F:I,r:.1})
    assert.equal(program.rules.length,structure.length)
    for(const [i,rule] of program.rules.entries()){
      const {kind,to}=structure[i]
      const ticks=Math.round(1/rule.clock.rate)
      clocks.add(rule.clock.kind)
      assert.ok(ticks>=6&&ticks<=256)
      close(rule.clock.rate*ticks,1)
      if(rule.clock.kind==='layer')assert.ok(i===1&&to.every(t=>t===i))
      if(rule.join){
        joins++
        const {phase,period}=rule.join
        assert.ok(phase>=0&&phase<period&&period<=8)
      }
      if(rule.test){
        sensors.add(rule.test.key)
        assert.ok(Number.isFinite(rule.test.cut))
        assert.equal(typeof rule.test.more,'boolean')
      }
      assert.equal(Boolean(rule.test),kind==='test')
      assert.equal(rule.count,rule.test?null:to.length)
      assert.deepEqual(Object.keys(rule.cases).map(Number),rule.test?[1,2]:[to.length])
      for(const [n,ops] of Object.entries(rule.cases)){
        assert.deepEqual(ops.map(op=>op.to),to.slice(0,+n))
        if(i===0){
          // Both choices must preserve the unique initial length stratum.
          const stratum=Math.floor(4096*Math.log10(norm(ops[0].d)/.14))
          assert.equal(stratum,(local*2653+789)&4095)
        }
        for(const op of ops){
          if(op.offset)offsets++
          assert.ok(norm(op.d)>0&&Number.isFinite(norm(op.d)))
          assert.ok(op.to>=0&&op.to<structure.length)
          const [x,y,z]=op.Q
          close(norm(x),1)
          close(norm(y),1)
          close(norm(z),1)
          close(dot(cross(x,y),z),1)
          for(const gain of [op.scale,op.q]){
            const total=Math.log(gain)*ticks
            assert.ok(total>=-3.4&&total<=3)
          }
        }
      }
    }
    if(!local){
      // Exercise the same public grammar without evaluating the full grid.
      const trace=grow(program,.2)
      assert.ok(trace.nodes.length>1)
      for(const node of trace.nodes){
        assert.ok(node.t<=.2+1e-8)
        assert.ok(node.p.every(Number.isFinite)&&Number.isFinite(node.r))
      }
    }
  }
}
assert.equal(clocks.size,2)
assert.deepEqual([...sensors].sort(),['age','height','span','step','time','width'])
assert.ok(offsets>0&&joins>0)
console.log('Sampler checks passed for 73 structures and 219 parameter draws.')
