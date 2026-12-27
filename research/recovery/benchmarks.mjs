// Synthetic reference observations, computed independently of the learner.
// F has three right-handed world-space columns. A measured section lies
// in the first and third columns, with its normal along the second.
export const examples = [
  {
    id: 'plant', label: 'Branching plants',
    description: 'A vertical stem divides seven times. Each pair of shoots opens at the same angle, and the plane of the fork rotates as the stems taper.',
    variants: [
      { name: 'Spore crown', angle: 27, twist: 55 },
      { name: 'Flat fan', angle: 28, twist: 0 },
      { name: 'Crossed forks', angle: 33, twist: 90 }
    ]
  },
  {
    id: 'shell', label: 'Coiled shells',
    description: 'The opening enlarges as it turns about an axis. Four turns of circular sections record its position, orientation and radius.',
    variants: [
      { name: 'Ammonite', w: 2.05, d: 0.38, t: 0 },
      { name: 'Turret shell', w: 1.28, d: 0.25, t: 4.20 },
      { name: 'Open coil', w: 2.5, d: 0.50, t: 0 }
    ]
  },
  {
    id: 'bryo', label: 'Bryozoan colonies',
    description: 'Branches extend from a helical axis. A branch divides when the span between its neighbors exceeds a threshold. Crossbars connect the resulting sheet.',
    variants: [
      { name: 'Archimedes', pitch: 0.17, lean: 60, spacing: 20 },
      { name: 'Tall helix', pitch: 0.32, lean: 48, spacing: 24 },
      { name: 'Flat tiers', pitch: 0.12, lean: 90, spacing: 18 }
    ]
  }
]

const rad = Math.PI / 180
const { cos, sin } = Math
const combine = (a,u,b,v) => a.map((x,i) => x*u + b[i]*v)
const cross = (a,b) => [
  a[1]*b[2]-a[2]*b[1],
  a[2]*b[0]-a[0]*b[2],
  a[0]*b[1]-a[1]*b[0]
]

// A symmetric Niklas-style bifurcation model with branching probability
// one. The lengths and widths follow the deterministic Explorer envelope.
function stemTrace({angle,twist}) {
  const F = [[1,0,0],[0,1,0],[0,0,1]]
  const nodes = [
    {parent:-1, p:[0,0,0], F, r:0.093, t:0, profile:false},
    {parent:0, p:[0,1,0], F, r:0.093*0.754, t:1/8, profile:false}
  ]
  let active = [1]
  for(let k=0;k<7;k++) {
    const next = []
    for(const parent of active) {
      const [side,axis] = nodes[parent].F
      for(const sign of [-1,1]) {
        const a = sign*angle*rad
        const y = combine(axis,cos(a),side,sin(a))
        const plane = combine(side,cos(a),axis,-sin(a))
        const x = combine(plane,cos(twist*rad),cross(y,plane),sin(twist*rad))
        const p = combine(nodes[parent].p,1,y,0.86*0.789**k)
        next.push(nodes.length)
        nodes.push({parent,p,F:[x,y,cross(x,y)],r:0.093*0.754**(k+2),t:(k+2)/8,profile:false})
      }
    }
    active = next
  }
  return {nodes,links:[]}
}

// Smooth Raup-style sections. At the lip the outer radius is one, the
// inner radius is D, and the center is displaced axially by T times its
// distance from the coiling axis. W is expansion over one full turn.
function apertureTrace({w,d,t:translation}) {
  const nodes = []
  for(let i=0;i<=256;i++) {
    const turns = (i-256)/64
    const theta = 2*Math.PI*turns + 0.91
    const scale = w**turns
    const center = scale*(1+d)/2
    const p = [center*cos(theta),center*sin(theta),center*translation]
    const F = [[cos(theta),sin(theta),0],[-sin(theta),cos(theta),0],[0,0,1]]
    nodes.push({parent:i-1,p,F,r:scale*(1-d)/2,t:i/256,profile:true})
  }
  return {nodes,links:[]}
}

// Deterministic Archimedes sheet in the Explorer convention, sampled at
// eight stations per turn. The angular coordinate u measures stations.
function colonyTrace({pitch,lean,spacing}) {
  const rise = 72*pitch
  const outward = sin(lean*rad)/2, upward = cos(lean*rad)/2
  const nodes = [], links = []
  function add(parent,u,j,t) {
    const theta = Math.PI*u/4 + 0.72
    const rho = 2+j*outward
    const p = [rho*cos(theta),u*rise/8+j*upward,rho*sin(theta)]
    const F = [[cos(theta),0,sin(theta)],[0,1,0],[-sin(theta),0,cos(theta)]]
    const index = nodes.length
    nodes.push({parent,p,F,r:j===0?0.37:0.11,t,profile:false})
    return index
  }
  for(let i=0;i<=24;i++) add(i-1,i,0,i/24)
  let row = []
  for(let i=0;i<24;i++) {
    const start = (i+1)/24
    row.push({u:i,gap:1,start,index:add(i,i,1,start)})
  }
  for(let j=2;j<=25;j++) {
    const next = []
    for(const {u,gap,start,index} of row) {
      // The two outer tips of a triple lie one gap on either side.
      // Measure the current span before advancing to the next row.
      const radius = 2+(j-1)*outward
      const span = Math.hypot(2*radius*sin(Math.PI*gap/4),2*gap*rise/8)
      const divide = span > spacing/10
      for(const v of divide?[u-gap/4,u+gap/4]:[u]) {
        const child = add(index,v,j,Math.max(start,j/25))
        next.push({u:v,gap:divide?gap/2:gap,start,index:child})
      }
    }
    // Negative offsets precede positive ones, preserving the front order.
    if(j%2===0) for(let i=1;i<next.length;i++) links.push([next[i-1].index,next[i].index])
    row = next
  }
  return {nodes,links}
}

// Reproducible continuous parameter draws for challenges beyond the gallery.
export function challenge(id,seed){
  let state=seed>>>0
  const draw=(a,b)=>{
    state=(Math.imul(1664525,state)+1013904223)>>>0
    return a+(b-a)*state/4294967296
  }
  if(id==='plant')return {angle:draw(16,41),twist:draw(0,130)}
  if(id==='shell')return {w:draw(1.25,2.8),d:draw(.18,.64),t:draw(0,4)}
  if(id==='bryo')return {pitch:draw(.11,.34),lean:draw(50,90),spacing:draw(17,29)}
}

export function observe(id,variant=0,seed=0) {
  const params = seed?challenge(id,seed):examples.find(item=>item.id===id)?.variants[variant]
  if(!params) throw new RangeError('Unknown reference or variant')
  return {plant:stemTrace,shell:apertureTrace,bryo:colonyTrace}[id](params)
}
