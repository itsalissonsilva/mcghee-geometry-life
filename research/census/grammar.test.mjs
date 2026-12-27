import { test } from 'node:test'
import assert from 'node:assert/strict'
import { at, enumerate, MUL, ROT, structures } from './grammar.mjs'

test('the frame group contains the 24 proper rotations of a cube', () => {
  assert.deepEqual(ROT[0], [0, 1, 2, 3, 4, 5])
  assert.equal(ROT.length, 24)
  assert.equal(new Set(ROT.map(String)).size, 24)
  for (const [i, r] of ROT.entries()) {
    const [a, b, c] = r.slice(0, 3).map(d => [0, 1, 2].map(axis =>
      d % 3 === axis ? (d < 3 ? 1 : -1) : 0))
    const det = a[0] * (b[1]*c[2] - b[2]*c[1]) +
                a[1] * (b[2]*c[0] - b[0]*c[2]) +
                a[2] * (b[0]*c[1] - b[1]*c[0])
    assert.equal(det, 1)
    assert.deepEqual(r.slice(3), r.slice(0, 3).map(d => (d+3)%6))
    for (const [j, q] of ROT.entries()) {
      assert.deepEqual(ROT[MUL[i][j]], q.map(d => r[d]))
    }
  }
})

// Independent oracle. Try every labeled transition table, then traverse
// from the root to erase the names. These small tables fit in memory.
test('BFS generation agrees with all bounded labeled transition tables', () => {
  const expected = new Set()
  let labeled = 0, reachable = 0, named = 0
  for (let n = 1; n <= 4; n++) {
    for (let code = 0; code < 3 ** n; code++) {
      const degrees = Array.from({length:n}, (_, i) => Math.floor(code / 3 ** i) % 3)
      const e = degrees.reduce((a,b) => a+b, 0)
      if (e > 4) continue
      const assignments = 144 ** e
      for (let table = 0; table < n ** e; table++) {
        labeled += assignments
        let v = table
        const rows = degrees.map(d => Array.from({length:d}, () => {
          const j = v % n
          v = Math.floor(v/n)
          return j
        }))
        const order = [0], arity = [], targets = [], free = []
        for (const i of order) {
          arity.push(rows[i].length)
          for (const j of rows[i]) {
            if (!order.includes(j)) order.push(j)
            else free.push(targets.length)
            targets.push(order.indexOf(j))
          }
        }
        if (order.length !== n) continue
        reachable += assignments
        const signature = JSON.stringify({n,e,targets,arity,free})
        if (!expected.has(signature)) named += assignments
        expected.add(signature)
      }
    }
  }
  assert.deepEqual([labeled, reachable, named],
    [2_310_956_266_468, 222_073_809_697, 62_870_059_297])
  assert.equal(expected.size, 188)
  const actual = structures()
  assert.equal(actual.length, expected.size)
  assert.deepEqual(new Set(actual.map(s => JSON.stringify(s))), expected)
})

// The number of fixed rotations is the number commuting with a given g.
// Sum the fixed assignments separately from prefix generation (Burnside).
function burnside({n,e}, vertical = false) {
  const group = ROT.map((_, i) => i).filter(i => !vertical || ROT[i][2] === 2)
  let sum = 0
  for (const g of group) {
    const directions = ROT[g].filter((d,i) => d === i).length
    const rotations = MUL[g].filter((v,i) => v === MUL[i][g]).length
    sum += directions ** e * rotations ** (e - n + 1)
  }
  return sum / group.length
}

test('each structure matches Burnside and covers every frame assignment', () => {
  let count = 0, weight = 0, vertical = 0
  for (const s of structures()) {
    const total = burnside(s)
    let local = 0, sum = 0
    enumerate(s, (dirs, rots, orbit) => {
      if (local === 0 || local === total - 1 || local === (total >> 1)) {
        assert.deepEqual(at(s, local), {dirs, rots, orbit})
        for (let edge = 0; edge < s.e; edge++) {
          if (!s.free.includes(edge)) assert.equal(rots[edge], 0)
        }
      }
      local++
      sum += orbit
    })
    assert.throws(() => at(s, -1), RangeError)
    assert.throws(() => at(s, total), RangeError)
    assert.throws(() => at(s, 0.5), RangeError)
    assert.equal(local, total)
    assert.equal(sum, 6 ** s.e * 24 ** (s.e - s.n + 1))
    count += local
    weight += sum
    vertical += burnside(s, true)
  }
  assert.deepEqual([count, weight, vertical], [11_456_806, 274_171_615, 68_608_880])
})

test('the full one-state two-slot grammar partitions into disjoint rotation orbits', () => {
  const s = structures().find(s => s.n === 1 && s.e === 2)
  const covered = new Set()
  enumerate(s, (dirs, rots, orbit) => {
    const images = new Set()
    for (let i = 0; i < ROT.length; i++) {
      const r = ROT[i]
      const inv = MUL[i].indexOf(0)
      const values = [...dirs.map(d => r[d]), ...rots.map(q => MUL[MUL[i][q]][inv])]
      images.add(values.reduce((a,b) => 24*a+b, 0))
    }
    assert.equal(images.size, orbit)
    assert.equal(images.values().next().value, Math.min(...images))
    for (const key of images) {
      assert.ok(!covered.has(key))
      covered.add(key)
    }
  })
  assert.equal(covered.size, 144 ** 2)
})
