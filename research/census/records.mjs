import assert from 'node:assert/strict'
import {ROT} from './grammar.mjs'
import {replay} from './replay.mjs'

// Compare rooted, undirected lattice graphs using exact coordinates. If timed,
// the label of each distinct edge is its first appearance. One rigid frame
// transformation then has to match every generation simultaneously.
export function signature(edges, basis, timed) {
  const transform = p => basis.slice(0,3).map(i => (i < 3 ? 1 : -1) * p[i%3]).join(',')
  const first = new Map()
  for (const e of edges) {
    const line = [transform(e), transform(e.slice(3))].sort().join('/')
    if (!first.has(line)) first.set(line,timed ? e[6] : 0)
  }
  return [...first].map(([edge,t]) => edge+'@'+t).sort().join('|')
}

export function classify(data) {
  const bins = data.histogram.filter(r=>r[0]===data.depth)
  const max = Math.max(...bins.map(r=>r[3]))
  const top = bins.filter(r=>r[3]===max)
  const ids = top.flatMap(r=>r.slice(5))
  // If future grammars produce more records, stream the winners from shards.
  assert.equal(ids.length,top.reduce((a,b)=>a+b[4],0))
  const winners = ids.map(id=>replay(data,id))
  function partition(timed) {
    const classes = new Map()
    for (const {id,edges} of winners) {
      const key = ROT.map(r=>signature(edges,r,timed)).sort()[0]
      if (!classes.has(key)) classes.set(key,[])
      classes.get(key).push(id)
    }
    return [...classes.values()]
  }
  const groups = partition(false)
  const histories = partition(true)
  const mirror = [3,1,2]
  const reflected = signature(winners[0].edges,mirror,true)
  const original = signature(winners[0].edges,ROT[0],true)
  const partners = [], poses = {}
  for (const p of winners) {
    for (const r of ROT) {
      const shape = signature(p.edges,r,true)
      if (shape === original || shape === reflected) {
        if (shape === reflected) partners.push(p.id)
        poses[p.id] = r.slice(0,3)
        break
      }
    }
  }
  return {max,groups,histories,partners,poses}
}
