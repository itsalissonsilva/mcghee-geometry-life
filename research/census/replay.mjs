import {structures,at,ROT,MUL} from './grammar.mjs'
const catalog = structures()
const directions = ['+X','+Y','+Z','−X','−Y','−Z']
const letter = i => String.fromCharCode(65+i)

export function replay(data, id) {
  const i = data.byStructure.findIndex(b => id >= b.first && id < b.first+b.seen)
  if (i < 0) throw new Error('Invalid census ID')
  const s = catalog[i]
  const {dirs,rots,orbit} = at(s,id-data.byStructure[i].first)
  const rules = []
  let k = 0
  for (const arity of s.arity) {
    const successors = []
    for(let slot=0;slot<arity;slot++,k++) successors.push({
      to:s.targets[k], axis:dirs[k], turn:rots[k]
    })
    rules.push(successors)
  }
  const edges = [], sites = new Set(['0,0,0']), lines = new Set(), axes = new Set()
  let nodes = [{p:[0,0,0],state:0,r:0}]
  const snapshots = []
  for(let t=1;t<=data.depth;t++) {
    const next = []
    for(const {p,state,r} of nodes) for(const {to,axis,turn} of rules[state]) {
      const dir = ROT[r][axis], q = [...p]
      q[dir%3] += dir<3 ? 1 : -1
      axes.add(dir%3)
      sites.add(q.join(','))
      lines.add((dir<3?p:q).join(',')+'/'+dir%3)
      edges.push([...p,...q,t])
      next.push({p:q,state:to,r:MUL[r][turn]})
    }
    snapshots.push({sites:sites.size, lines:lines.size, dim:axes.size, steps:edges.length})
    nodes = next
  }
  const code = rules.map((row,j)=>[letter(j),row.map(({to,axis,turn})=>({
    state:letter(to), move:directions[axis], rotation:ROT[turn].slice(0,3).map(a=>directions[a]).join(' ')
  }))])
  return {id, structure:i+1, n:s.n, e:s.e, orbit, code, edges, snapshots}
}
