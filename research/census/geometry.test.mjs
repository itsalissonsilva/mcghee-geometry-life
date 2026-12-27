import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync, readFileSync} from 'node:fs'
import {ROT, enumerate, structures} from './grammar.mjs'
import {signature} from './records.mjs'
import {replay} from './replay.mjs'

const data = JSON.parse(readFileSync(new URL('census.json',import.meta.url)))
const path = new URL('runs/groups.bin',import.meta.url)
const archive = existsSync(path) ? readFileSync(path) : null
const requiresArchive = {skip: archive ? false : 'Run the geometry census to check its groups'}
const word = id => archive.readUInt32LE(4 * (id - 1))
const representative = id => word(id) & 0xffffff
const posed = id => signature(replay(data,id).edges, ROT[word(id) >>> 24], false)

test('Every program points directly to an earlier or equal representative',requiresArchive,()=>{
  assert.equal(archive.length,4 * data.counts.canonical)
  for (let id = 1; id <= data.counts.canonical; id++) {
    const entry = word(id), rep = entry & 0xffffff
    if (!rep || rep > id || (entry >>> 24) >= 24 || representative(rep) !== rep) {
      assert.fail('Invalid geometry entry for program ' + id)
    }
  }
})

test('Cartesian segment sets coincide after alignment across all 188 structures',requiresArchive,()=>{
  const sample = new Set()
  for (const {first,seen} of data.byStructure) {
    for (const i of [0, Math.floor(seen/2), seen-1]) sample.add(first+i)
  }
  // Additional evenly spaced IDs cover the largest structures in proportion
  // to their program counts. Explicitly include members other than the root.
  for (let id = 14027; id <= data.counts.canonical; id += 57431) sample.add(id)
  let comparisons = 0
  for (const id of sample) {
    const rep = representative(id)
    if (id === rep) continue
    assert.equal(posed(id),posed(rep),'Program '+id+' vs representative '+rep)
    comparisons++
  }
  assert.ok(comparisons > 0)
})

// A line through the seed is determined by its two unordered arm lengths.
// The first step is +X and discovery edges have identity rotation. Hence
// every reachable state has an occurrence in the identity frame. A line
// requires every step to follow X and every rotation into a nonterminal
// state to preserve that axis up to sign. All such edges fire by depth 4.
function lineClasses() {
  const classes = new Map()
  const pos = new Int8Array(511), sign = new Int8Array(511), state = new Uint8Array(511)
  sign[0] = 1
  let id = 0
  for (const s of structures()) {
    const offset = [0]
    for (const a of s.arity) offset.push(offset.at(-1)+a)
    enumerate(s,(dirs,rots)=>{
      id++
      if (!s.e) return
      for (let j=0; j<s.e; j++) {
        if (dirs[j]%3 || (s.arity[s.targets[j]] && ROT[rots[j]][0]%3)) return
      }
      let lo = 0, hi = 0, head = 0, end = 1
      for (let g=0; g<data.depth; g++) {
        const stop = end
        for (; head<stop; head++) {
          const u = state[head]
          for (let j=offset[u]; j<offset[u+1]; j++) {
            const x = pos[head] + (dirs[j] ? -sign[head] : sign[head])
            lo = Math.min(x,lo)
            hi = Math.max(x,hi)
            pos[end] = x
            sign[end] = ROT[rots[j]][0] ? -sign[head] : sign[head]
            state[end++] = s.targets[j]
          }
        }
      }
      const key = Math.min(-lo,hi)+'/'+Math.max(-lo,hi)
      const c = classes.get(key) ?? {first:id,count:0}
      if (representative(id) !== c.first) assert.fail('Wrong line for program '+id)
      c.count++
      classes.set(key,c)
    })
  }
  assert.equal(id,data.counts.canonical)
  return classes
}

test('The isolated seed, all rooted lines and both maximum forms have exact multiplicities',requiresArchive,()=>{
  const lines = lineClasses()
  assert.equal(lines.size,31)
  assert.equal([...lines.values()].reduce((s,c)=>s+c.count,0),61959)
  assert.equal(lines.get('0/1').count,2175)
  assert.equal(lines.get('1/1').count,2274)
  assert.equal(lines.get('0/2').count,3763)
  assert.equal(lines.get('8/8').count,10736)
  const remaining = new Map([[1,1]])
  for (const {first,count} of lines.values()) remaining.set(first,count)
  const champions = data.records.groups
  assert.deepEqual(champions.map(group=>group.length),[4,4])
  for (const group of champions) {
    const first = Math.min(...group)
    const shape = posed(first)
    for (const id of group) {
      assert.equal(representative(id),first)
      assert.equal(posed(id),shape)
    }
    remaining.set(first,4)
  }
  assert.notEqual(posed(champions[0][0]),posed(champions[1][0]))
  // A full pass excludes spurious members from every class above.
  for (let id=1; id<=data.counts.canonical; id++) {
    const rep = representative(id)
    if (remaining.has(rep)) remaining.set(rep,remaining.get(rep)-1)
  }
  for (const [rep,n] of remaining) assert.equal(n,0,'Membership of representative '+rep)
})
