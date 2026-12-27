// The six local directions are +X, +Y, +Z, -X, -Y, -Z in that order.
// Choose the images of X and Y, then use X cross Y to exclude reflections.
const opposite = d => (d + 3) % 6
export const ROT = []
for (let x = 0; x < 6; x++) {
  for (let y = 0; y < 6; y++) {
    if (x % 3 === y % 3) continue
    const z = 3 - (x % 3) - (y % 3)
    const negative = ((x >= 3) !== (y >= 3)) !== ((x + 1) % 3 !== y % 3)
    ROT.push([x, y, negative ? opposite(z) : z, opposite(x), opposite(y), negative ? z : opposite(z)])
  }
}

// MUL[parent][edge] applies the edge rotation first. Identity has index 0.
export const MUL = ROT.map(p => ROT.map(q =>
  ROT.findIndex(r => r[0] === p[q[0]] && r[1] === p[q[1]])
))

// Scan state rows from the root, preserving slot order. A previously unseen
// target must have the next unused index. This fixes all state names.
export function structures() {
  const result = []
  const arity = [], targets = [], free = []
  function row(i, seen) {
    if (i === seen) {
      result.push({n: seen, e: targets.length, targets: [...targets], arity: [...arity], free: [...free]})
      return
    }
    for (let k = 0; k <= 2 && targets.length + k <= 4; k++) {
      arity.push(k)
      slots(i, seen, k)
      arity.pop()
    }
  }
  function slots(i, seen, remaining) {
    if (!remaining) return row(i + 1, seen)
    for (let j = 0; j <= seen && j < 4; j++) {
      // On a discovery edge we choose the new state's local frame so
      // that its incoming rotation is identity. All other edges are free.
      if (j < seen) free.push(targets.length)
      targets.push(j)
      slots(i, seen + (j === seen ? 1 : 0), remaining - 1)
      targets.pop()
      if (j < seen) free.pop()
    }
  }
  row(0, 1)
  return result.sort((a, b) => a.n - b.n || a.e - b.e)
}

// A global rotation g acts on directions by g and on the remaining frame
// rotations by conjugation. Identity rotations stay fixed on discovery edges.
const conjugate = MUL.map((row, g) => row.map(gq => MUL[gq][row.indexOf(0)]))
const group = ROT.map((_, i) => i)
const tables = new Map()

// Only the subgroup preserving the prefix can identify its continuations.
// Cache the smallest representative for each next symbol and its stabilizer.
function choices(stabilizer, action) {
  const key = (action === ROT ? 'd' : 'r') + stabilizer.join(',')
  if (tables.has(key)) return tables.get(key)
  const list = []
  for (let value = 0; value < action[0].length; value++) {
    if (stabilizer.some(g => action[g][value] < value)) continue
    list.push([value, stabilizer.filter(g => action[g][value] === value)])
  }
  tables.set(key, list)
  return list
}

// Share suffixes with the same remaining symbols and stabilizer. The size
// of each suffix allows direct lookup by index without scanning a structure.
const plans = new Map()
function plan({e, free}) {
  function compile(i, stabilizer) {
    const key = [e, free.length, i, ...stabilizer].join(',')
    if (plans.has(key)) return plans.get(key)
    const node = {orbit: 24 / stabilizer.length, count: 1, branches: []}
    if (i < e + free.length) {
      node.count = 0
      for (const [value, subgroup] of choices(stabilizer, i < e ? ROT : conjugate)) {
        const next = compile(i + 1, subgroup)
        node.branches.push({value, next})
        node.count += next.count
      }
    }
    plans.set(key, node)
    return node
  }
  return compile(0, group)
}

// The callback must copy dirs and rots if it retains them after returning.
export function enumerate(structure, visit) {
  const {e, free} = structure
  const dirs = Array(e).fill(0), rots = Array(e).fill(0)
  function step(i, node) {
    if (!node.branches.length) return visit(dirs, rots, node.orbit)
    const out = i < e ? dirs : rots
    const edge = i < e ? i : free[i - e]
    for (let j = 0; j < node.branches.length; j++) {
      const {value, next} = node.branches[j]
      out[edge] = value
      step(i + 1, next)
    }
  }
  step(0, plan(structure))
}

export function at(structure, index) {
  const {e, free} = structure
  const dirs = Array(e).fill(0), rots = Array(e).fill(0)
  let node = plan(structure)
  if (!Number.isSafeInteger(index) || index < 0 || index >= node.count) {
    throw new RangeError('Program index outside structure')
  }
  for (let i = 0; node.branches.length; i++) {
    for (const {value, next} of node.branches) {
      if (index < next.count) {
        if (i < e) dirs[i] = value
        else rots[free[i - e]] = value
        node = next
        break
      }
      index -= next.count
    }
  }
  return {dirs, rots, orbit: node.orbit}
}
