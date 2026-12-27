import {ROT, MUL} from './grammar.mjs'

const group = ROT.map((r,g) => ({
  vertical: r[2] === 2,
  fixed: r.filter((v,d) => v === d).length,
  commuting: MUL[g].filter((v,q) => v === MUL[q][g]).length
}))

// Independent expected counts for every structure by Burnside's lemma.
export function count({e, n}, vertical = false) {
  const G = vertical ? group.filter(g => g.vertical) : group
  return G.reduce((s,g) => s + g.fixed ** e * g.commuting ** (e-n+1), 0) / G.length
}

export function counts(list) {
  let raw = 0
  for (let n = 1; n <= 4; n++) {
    let ways = [1,0,0,0,0]
    for (let i = 0; i < n; i++) ways = ways.map((v,k) => v + (ways[k-1]||0) + (ways[k-2]||0))
    raw += ways.reduce((s,v,k) => s + v * (144 * n) ** k, 0)
  }
  const sum = fn => list.reduce((s,t) => s + fn(t), 0)
  return {
    raw,
    reachable: sum(t => [0,1,1,2,6][t.n] * 144 ** t.e),
    named: sum(t => 144 ** t.e),
    framed: sum(t => 6 ** t.e * 24 ** (t.e-t.n+1)),
    vertical: sum(t => count(t,true)),
    canonical: sum(t => count(t))
  }
}
