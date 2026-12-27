import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync, readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {at, structures} from './grammar.mjs'
import {DEPTH, STRIDE, instrument, record} from './measure.mjs'

// Replay in Cartesian coordinates without the production rotation tables,
// integer address packing or axis masks. Matrices store their columns.
const axes = [[1,0,0], [0,1,0], [0,0,1], [-1,0,0], [0,-1,0], [0,0,-1]]
function apply(frame, vector) {
  return [0,1,2].map(i => vector.reduce((sum,x,k) => sum + x*frame[k][i], 0))
}
const rotations = []
for (const [x,y,z] of axes) {
  for (const [u,v,w] of axes) {
    if (x*u + y*v + z*w === 0) {
      rotations.push([[x,y,z], [u,v,w], [y*w-z*v, z*u-x*w, x*v-y*u]])
    }
  }
}

function replay({arity,targets}, {dirs,rots,orbit}) {
  const points = new Set(['0,0,0']), edges = new Set()
  const spans = [new Set([0]), new Set([0]), new Set([0])]
  let front = [{state:0, p:[0,0,0], frame:axes.slice(0,3)}]
  const result = []
  for (let gen = 1; gen <= DEPTH; gen++) {
    const next = []
    for (const {state,p,frame} of front) {
      const first = arity.slice(0,state).reduce((a,b) => a+b, 0)
      for (let j = first; j < first+arity[state]; j++) {
        const delta = apply(frame,axes[dirs[j]])
        const q = p.map((v,k) => v+delta[k])
        points.add(String(q))
        edges.add([String(p),String(q)].sort().join('|'))
        q.forEach((v,k) => spans[k].add(v))
        const child = rotations[rots[j]].map(col => apply(frame,col))
        next.push({state:targets[j], p:q, frame:child})
      }
    }
    result.push({sites:points.size, dimension:spans.filter(s => s.size>1).length})
    front = next
  }
  return result.map(snapshot => ({...snapshot, finalSegments:edges.size, orbit}))
}

function check(bytes, index, s, program, label) {
  replay(s,program).forEach((expected,g) => {
    assert.deepEqual(record(bytes,index,g+1),expected, label + ', generation ' + (g+1))
  })
}

test('A terminal state preserves the root through all eight generations', () => {
  assert.equal(DEPTH,8)
  const b = new Uint8Array(STRIDE)
  instrument({n:1,arity:[0],targets:[]})([],[],1,b,0)
  for (let d = 1; d <= 8; d++) {
    assert.deepEqual(record(b,0,d),{sites:1, dimension:0, finalSegments:0, orbit:1})
  }
})

test('Opposing steps count a retraced edge once and advance the front', () => {
  const b = new Uint8Array(2*STRIDE)
  const grow = instrument({n:1,arity:[2],targets:[0,0]})
  grow([0,3],[0,0],6,b,0)
  grow([5,5],[0,0],6,b,STRIDE)
  for (let d = 1; d <= DEPTH; d++) {
    assert.deepEqual(record(b,0,d),{sites:2*d+1, dimension:1, finalSegments:16, orbit:6})
    assert.deepEqual(record(b,1,d),{sites:d+1, dimension:1, finalSegments:8, orbit:6})
  }
})

test('Two states at a shared point continue in different directions', () => {
  const s = {n:3,arity:[2,1,1],targets:[1,2,1,2]}
  const grow = instrument(s)
  const b = new Uint8Array(2*STRIDE)
  grow([0,0,1,2],[0,0,0,0],24,b,0)
  grow([0,0,1,4],[0,0,0,0],24,b,STRIDE)
  for (let d = 1; d <= DEPTH; d++) {
    for (const index of [0,1]) {
      assert.deepEqual(record(b,index,d),{
        sites:2*d, dimension:d === 1 ? 1 : 3-index, finalSegments:15, orbit:24
      })
    }
  }
})

test('A noncommuting sequence of frame rotations agrees with Cartesian replay', () => {
  const s = {n:2,arity:[2,2],targets:[0,1,0,1]}
  const program = {dirs:[4,1,2,3],rots:[5,0,9,14],orbit:24}
  const b = new Uint8Array(STRIDE)
  instrument(s)(program.dirs,program.rots,program.orbit,b,0)
  check(b,0,s,program,'Two states')
})

const manifest = new URL('./runs/manifest.json',import.meta.url)
test('All census shards match their digests and sampled growth histories', {
  skip:existsSync(manifest) ? false : 'Run the census to check the archive'
}, () => {
  const {version,depth,stride,results} = JSON.parse(readFileSync(manifest,'utf8'))
  const list = structures()
  assert.equal(depth,DEPTH)
  assert.equal(stride,STRIDE)
  assert.equal(results.length,188)
  let count = 0
  for (const [i,{i:id,seen,sha256}] of results.entries()) {
    assert.equal(i,id)
    const bytes = gunzipSync(readFileSync(new URL(version+'/'+id+'.bin.gz',manifest)))
    assert.equal(bytes.length,STRIDE*seen)
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256)
    const samples = new Set([0,Math.floor(seen/3),Math.floor(seen/2),seen-1])
    for (const j of samples) {
      check(bytes,j,list[i],at(list[i],j),'Structure '+i+', index '+j)
    }
    count += seen
  }
  assert.equal(count,11456806)
})
