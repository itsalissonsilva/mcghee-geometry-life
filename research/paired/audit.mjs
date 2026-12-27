// Post hoc geometric screens. No program, state, clock, parameter or cluster
// enters the tests. Width, height and depth include the radii of the sites.
export const criteria={
  crab:['Mirror agreement','Broad, shallow form','Solid central body','Paired side branches','Distributed roots','Distinct front pair'],
  human:['Mirror agreement','Upright proportions','Head and neck','Central torso','Upper side branches','Two descending branches']
}
export const thresholds={
  crab:[.78,.65,.70,.80,.65,.60],
  human:[.78,.65,.65,.65,.65,.65]
}
export const cutoff=.80

const {min,max,abs,sqrt}=Math
const ramp=(x,a,b)=>max(0,min(1,(x-a)/(b-a)))
const band=(x,a,b,c,d)=>min(ramp(x,a,b),ramp(x,d,c))
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]

// Symmetric Jacobi eigensolver. Use site centres so rescaling every radius
// together cannot change which plane is selected for the projection.
function axes(nodes){
  let x=0,y=0,z=0
  for(const {p} of nodes){x+=p[0];y+=p[1];z+=p[2]}
  x/=nodes.length;y/=nodes.length;z/=nodes.length
  let xx=0,yy=0,zz=0,xy=0,xz=0,yz=0
  for(const {p} of nodes){
    const a=p[0]-x,b=p[1]-y,c=p[2]-z
    xx+=a*a;yy+=b*b;zz+=c*c;xy+=a*b;xz+=a*c;yz+=b*c
  }
  const m=[[xx,xy,xz],[xy,yy,yz],[xz,yz,zz]]
  const v=[[1,0,0],[0,1,0],[0,0,1]]
  const eps=(xx+yy+zz)*1e-13
  for(let sweep=0;sweep<6;sweep++){
    for(let i=0;i<2;i++)for(let j=i+1;j<3;j++){
      if(abs(m[i][j])<=eps)continue
      const theta=.5*Math.atan2(2*m[i][j],m[i][i]-m[j][j])
      const c=Math.cos(theta),s=Math.sin(theta)
      for(let k=0;k<3;k++){
        let a=m[k][i],b=m[k][j]
        m[k][i]=c*a+s*b;m[k][j]=c*b-s*a
      }
      for(let k=0;k<3;k++){
        let a=m[i][k],b=m[j][k]
        m[i][k]=c*a+s*b;m[j][k]=c*b-s*a
        a=v[i][k];b=v[j][k]
        v[i][k]=c*a+s*b;v[j][k]=c*b-s*a
      }
    }
  }
  return [0,1,2].sort((a,b)=>m[b][b]-m[a][a]).map(i=>v[i])
}

// Degree includes fusion links. A terminal chain runs from a free end to
// the first junction in the undirected graph, including at the seed.
function graph(nodes,links){
  const n=nodes.length,deg=new Uint32Array(n),sum=new Uint32Array(n),edges=[]
  function edge(a,b){
    deg[a]++;deg[b]++;sum[a]+=b;sum[b]+=a
    edges.push(a,b)
  }
  for(let i=0;i<n;i++)if(nodes[i].parent>=0)edge(nodes[i].parent,i)
  const count=edges.length
  for(const [i,j] of links)edge(i,j)
  const tips=[]
  for(let i=0;i<n;i++)if(deg[i]===1){
    let last=i,j=sum[i],neck=j
    while(deg[j]===2){
      if(nodes[j].r<nodes[neck].r)neck=j
      const k=sum[j]-last
      last=j;j=k
    }
    if(deg[j]>2)tips.push({i,j,last,neck})
  }
  return {deg,sum,tips,edges,count}
}

function project(nodes,v){
  const a=new Float64Array(nodes.length)
  let lo=Infinity,hi=-Infinity
  for(let i=0;i<nodes.length;i++){
    a[i]=dot(nodes[i].p,v)
    lo=min(lo,a[i]-nodes[i].r)
    hi=max(hi,a[i]+nodes[i].r)
  }
  const mid=(lo+hi)/2
  for(let i=0;i<a.length;i++)a[i]-=mid
  return {a,span:hi-lo}
}

// For at most 32 equally spaced sites, find the closest reflected counterpart
// of equal graph degree. Penalise radius differences and left/right imbalance.
function mirror(nodes,deg,x,y,z,w){
  let left=0,right=0,total=0
  for(const a of x)if(a<-.04*w)left++;else if(a>.04*w)right++
  if(!left||!right)return 0
  const count=min(nodes.length,32)
  for(let k=0;k<count;k++){
    const i=Math.floor((k+.5)*nodes.length/count)
    let d=(.16*w)**2
    for(let j=0;j<nodes.length;j++)if(deg[i]===deg[j]){
      const dx=x[i]+x[j]
      if(dx*dx>=d)continue
      const dy=y[i]-y[j],dz=z[i]-z[j],dr=nodes[i].r-nodes[j].r
      d=min(d,dx*dx+dy*dy+dz*dz+dr*dr)
    }
    total+=sqrt(d)
  }
  return max(0,1-total/(.16*w*count))*sqrt(min(left,right)/max(left,right))
}

// Probe a 3D point against the swept segments in the renderer. A tiny strand
// crossing the sample point cannot count as a thick body. Coordinates below
// are fractions of width or height, with y measured from the lower bound.
function solidity(nodes,g,x,y,z,u,v,radius){
  let best=0
  for(let k=0;k<g.count;k+=2){
    const i=g.edges[k],j=g.edges[k+1]
    const a=nodes[i].r,b=nodes[j].r
    const dx=x[j]-x[i],dy=y[j]-y[i],dz=z[j]-z[i],dr=b-a
    const sx=u-x[i],sy=v-y[i],sz=-z[i]
    const len=dx*dx+dy*dy+dz*dz-dr*dr
    const t=len<=0?+(b>a):ramp(sx*dx+sy*dy+sz*dz+a*dr,0,len)
    const r=a+t*dr
    const d=sqrt((sx-dx*t)**2+(sy-dy*t)**2+(sz-dz*t)**2)
    best=max(best,ramp(r-d,-.4*radius,radius))
    if(best===1)break
  }
  return best
}

function ends(nodes,g,x,y,z,w,h,sign){
  const tips=[]
  for(const {i,j,last,neck} of g.tips){
    tips.push({i,j,last,px:x[i]/w,py:.5+sign*y[i]/h,pz:z[i]/w,r:nodes[i].r/w,
      ax:x[j]/w,ay:.5+sign*y[j]/h,nr:nodes[neck].r/w,ny:.5+sign*y[neck]/h})
  }
  return tips
}

function bilateral(a,b){
  return ramp(sqrt((a.px+b.px)**2+(a.py-b.py)**2+(a.pz-b.pz)**2+(a.r-b.r)**2),.18,.025)
}

function human(tips,form,mirror,torso){
  let head=0,arms=0,legs=0,upper=0,lower=0,extra=0
  let top=null
  const limb=[null,null,null,null]
  const values=[0,0,0,0]
  for(const t of tips){
    const x=abs(t.px),y=t.py
    const crown=min(ramp(x,.14,.035),ramp(y,.77,.89),
      band(t.r*form,.025,.06,.11,.19),ramp(t.r/max(t.nr,1e-12),1.04,1.6),
      ramp(y-t.ny,.015,.09),ramp(abs(t.ax),.25,.09))
    if(crown>head){head=crown;top=t}
    const side=+(t.px>0)
    const lateral=min(ramp(x,.215,.36),band(y,.12,.28,.70,.84),
      ramp(abs(t.ax),.29,.15),band(t.ay,.425,.58,.81,.92),ramp(x-abs(t.ax),.06,.17))
    const down=min(band(x,.025,.095,.235,.34),ramp(y,.21,.085),
      ramp(abs(t.ax),.27,.14),band(t.ay,.23,.36,.54,.68),ramp(t.ay-y,.155,.30))
    if(lateral>0){upper++;if(lateral>values[side]){values[side]=lateral;limb[side]=t}}
    if(down>0){lower++;if(down>values[side+2]){values[side+2]=down;limb[side+2]=t}}
  }
  if(top)for(const t of tips){
    if(t.py>.81&&Math.hypot(top.px-t.px,top.py-t.py,top.pz-t.pz)>.045)extra++
  }
  if(limb[0]&&limb[1])arms=min(values[0],values[1],bilateral(limb[0],limb[1]),2/upper)
  if(limb[2]&&limb[3])legs=min(values[2],values[3],bilateral(limb[2],limb[3]),2/lower)
  if(arms&&legs){
    const separation=min(limb[0].ay,limb[1].ay)-max(limb[2].ay,limb[3].ay)
    const distinct=new Set(limb.map(t=>t.i)).size===4
    const levels=distinct?ramp(separation,.04,.18):0
    arms=min(arms,levels)
    legs=min(legs,levels)
  }
  const spare=max(0,tips.length-6)
  return [mirror,band(form,.24,.49,1.07,1.33),head/(1+extra),torso,arms/(1+.4*spare),legs/(1+.4*spare)]
}

// Collapse two free prongs at a distal three-way junction to a single reach.
// Only a stem tracing back to the central region can qualify as a side branch.
function crab(tips,g,x,y,z,w,h,sign,broad,mirror,body){
  const branches=[[],[]],pairs=[]
  const fork=new Map()
  for(const t of tips){
    if(g.deg[t.j]!==3||abs(t.ax)<.23)continue
    const a=fork.get(t.j)
    if(!a){fork.set(t.j,t);continue}
    if(Math.hypot(a.px-t.px,(a.py-t.py)*h/w,a.pz-t.pz)<.055)continue
    let j=g.sum[t.j]-t.last-a.last,prev=t.j
    while(g.deg[j]===2){
      const next=g.sum[j]-prev
      prev=j;j=next
    }
    if(g.deg[j]<3)continue
    t.px=t.ax;t.py=t.ay;t.pz=z[t.j]/w
    t.ax=x[j]/w;t.ay=.5+sign*y[j]/h
    t.fork=true;a.skip=true
  }
  for(const t of tips){
    if(t.skip||abs(t.px)<.245||abs(t.ax)>.295||abs(t.px)-abs(t.ax)<.075||t.ax*t.px<-.035)continue
    branches[+(t.px>0)].push(t)
  }
  const [left,right]=branches
  left.sort((a,b)=>b.py-a.py);right.sort((a,b)=>b.py-a.py)
  let j=0
  for(const a of left){
    while(j<right.length&&right[j].py>a.py+.095)j++
    if(j===right.length)break
    const b=right[j]
    if(abs(a.py-b.py)>.095||bilateral(a,b)<.45)continue
    j++
    const py=(a.py+b.py)/2
    if(pairs.length&&pairs.at(-1).py-py<.065)continue
    pairs.push({a,b,py,ay:(a.ay+b.ay)/2})
  }
  let front=0,spread=0
  const n=pairs.length
  if(n>=2){
    const {a,b,py}=pairs[0]
    const mean=pairs.slice(1).reduce((r,p)=>r+p.a.r+p.b.r,0)/(2*(n-1))
    const claw=t=>t.fork?1:min(ramp(t.r/max(mean,1e-12),1.15,2.05),ramp(t.r,.018,.048))
    front=min(claw(a),claw(b),ramp(py,.53,.74),bilateral(a,b))
    const roots=pairs.map(p=>p.ay).sort((a,b)=>a-b)
    let distinct=1,last=roots[0]
    for(const root of roots)if(root-last>.035){last=root;distinct++}
    spread=min(ramp(roots.at(-1)-roots[0],.10,.28),ramp(distinct,1,3))
  }
  const paired=min(ramp(n,1,4),5/max(n,1),2*n/max(1,left.length+right.length),12/max(1,tips.length))
  return [mirror,broad,body,paired,spread,front]
}

function record(type,parts,basis,best){
  const passParts=parts.every((v,i)=>v>=thresholds[type][i])
  const score=parts.reduce((a,b)=>a+b,0)/parts.length
  const pass=passParts&&score>=cutoff
  if(best&&(best.pass!==pass?best.pass:best.score>=score))return best
  return {parts,basis,score,pass}
}

export function audit({nodes,links=[]}){
  const result={},g=graph(nodes,links)
  const basis=axes(nodes),p=basis.map(v=>project(nodes,v))
  for(let i=0;i<2;i++){
    const {a:x,span:w}=p[i],{a:y,span:h}=p[1-i],{a:z,span:d}=p[2]
    if(!w||!h)continue
    const form=w/h
    const reflection=mirror(nodes,g.deg,x,y,z,w)
    const broad=min(band(form,.85,1.2,2.65,3.5),ramp(d/w,.55,.28))
    let body=0
    for(const u of [-.105,0,.105])for(const v of [-.11,0,.11]){
      body+=solidity(nodes,g,x,y,z,u*w,v*h,.045*w)
    }
    body/=9
    for(const sign of [1,-1]){
      const right=basis[i],up=basis[1-i].map(t=>t*sign),view=[right,up,cross(right,up)]
      const tips=ends(nodes,g,x,y,z,w,h,sign)
      let torso=0
      for(const v of [-.05,.03,.11,.19])torso+=solidity(nodes,g,x,y,z,0,sign*v*h,.046*h)/4
      result.human=record('human',human(tips,form,reflection,torso),view,result.human)
      result.crab=record('crab',crab(tips,g,x,y,z,w,h,sign,broad,reflection,body),view,result.crab)
    }
  }
  for(const type of ['crab','human'])if(!result[type])result[type]=record(type,criteria[type].map(()=>0),basis)
  return result
}
