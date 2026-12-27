// All descriptors are defined on measured sites and rooted edges.
// No target classes, coordinate system or absolute length units enter the metric.
export const labels=['Breadth','Depth','Mean bend','Directness','Fork density','Link density','Turn alignment','Step growth','Radius growth','Thickness']
export const fields=labels.length+4
export const clamp=x=>Math.max(0,Math.min(1,x))
const curve=x=>.5+Math.atan(6*x)/Math.PI
const sq=x=>x*x

// Square roots of the two smaller covariance eigenvalues relative to the largest.
function ratios(xx,yy,zz,xy,xz,yz){
  const q=(xx+yy+zz)/3
  if(q<=0)return [0,0]
  const a=xx-q,b=yy-q,c=zz-q
  const p=Math.sqrt((sq(a)+sq(b)+sq(c)+2*(sq(xy)+sq(xz)+sq(yz)))/6)
  if(p<1e-13*q)return [1,1]
  const det=a*b*c+2*xy*xz*yz-a*yz*yz-b*xz*xz-c*xy*xy
  const t=Math.acos(Math.min(1,Math.max(-1,det/(2*p*p*p))))/3
  const hi=q+2*p*Math.cos(t),lo=q+2*p*Math.cos(t+2*Math.PI/3)
  return [Math.sqrt(clamp((3*q-hi-lo)/hi)),Math.sqrt(clamp(lo/hi))]
}
export function measure(trace){
  const {nodes,links}=trace,n=nodes.length,k=n-1
  const root=nodes[0].p,children=new Uint8Array(n),path=new Float64Array(n)
  let mx=0,my=0,mz=0,xx=0,yy=0,zz=0,xy=0,xz=0,yz=0
  let turn=0,bends=0,reach=0,forks=0,thick=0,step=0,rad=0
  let sx=0,sy=0,sz=0,turnWeight=0,maxD=0
  for(let i=0;i<n;i++){
    const a=nodes[i],p=a.p,x=p[0]-mx,y=p[1]-my,z=p[2]-mz
    mx+=x/(i+1);my+=y/(i+1);mz+=z/(i+1)
    xx+=x*(p[0]-mx);yy+=y*(p[1]-my);zz+=z*(p[2]-mz)
    xy+=x*(p[1]-my);xz+=x*(p[2]-mz);yz+=y*(p[2]-mz)
    const d2=sq(p[0]-root[0])+sq(p[1]-root[1])+sq(p[2]-root[2])
    maxD=Math.max(maxD,d2)
    if(!i)continue
    const b=nodes[a.parent],v=b.p
    if(++children[a.parent]===2)forks++
    const dx=p[0]-v[0],dy=p[1]-v[1],dz=p[2]-v[2]
    const len=Math.sqrt(dx*dx+dy*dy+dz*dz)
    path[i]=path[a.parent]+len
    reach+=path[i]?Math.sqrt(d2)/path[i]:0
    rad+=Math.log(a.r/b.r)
    thick+=a.r/(a.r+len)
    if(b.parent<0||!len)continue
    const u=nodes[b.parent].p,ex=v[0]-u[0],ey=v[1]-u[1],ez=v[2]-u[2]
    const prev=Math.sqrt(ex*ex+ey*ey+ez*ez)
    if(!prev)continue
    const inv=1/(prev*len)
    turn+=Math.acos(Math.min(1,Math.max(-1,(dx*ex+dy*ey+dz*ez)*inv)))
    const cx=(dy*ez-dz*ey)*inv,cy=(dz*ex-dx*ez)*inv,cz=(dx*ey-dy*ex)*inv
    sx+=cx;sy+=cy;sz+=cz
    turnWeight+=Math.sqrt(cx*cx+cy*cy+cz*cz)
    step+=Math.log(len/prev)
    bends++
  }
  const v=[...ratios(xx,yy,zz,xy,xz,yz),turn/(Math.PI*(bends||1)),reach/k,2*forks/k,links.length/k,
    turnWeight>1e-9?Math.sqrt(sx*sx+sy*sy+sz*sz)/turnWeight:0,curve(step/(bends||1)),curve(rad/k),thick/k].map(clamp)
  if(!v.every(Number.isFinite)||!Number.isFinite(maxD))throw Error('Non-finite measurement')
  // A cheap, rotation-invariant dispersion score for choosing one program per cell.
  // The participation ratio discounts a few very distant outliers.
  let fourth=0
  for(let i=0;i<n;i++){
    const p=nodes[i].p
    fourth+=sq(sq(p[0]-mx)+sq(p[1]-my)+sq(p[2]-mz))
  }
  const quality=fourth?clamp(sq(xx+yy+zz)/(fourth*(n+16))):0
  return {n,forks,links:links.length,capped:!!trace.capped,quality,v}
}
export function encode(buffer,i,row){
  let pos=i*fields
  buffer[pos++]=row.n|(row.capped?0x8000:0)
  buffer[pos++]=row.forks
  buffer[pos++]=row.links
  buffer[pos++]=Math.round(row.quality*65535)
  for(const val of row.v)buffer[pos++]=Math.round(val*65535)
}
export function decode(buffer,i,id=i+1){
  let pos=i*fields
  const first=buffer[pos++],n=first&32767,capped=!!(first&32768)
  const forks=buffer[pos++],links=buffer[pos++],quality=buffer[pos++]/65535
  const v=[]
  for(let j=0;j<labels.length;j++)v.push(buffer[pos++]/65535)
  return {id,n,capped,forks,links,quality,v}
}
export function distance(a,b){
  let sum=0
  for(let i=0;i<labels.length;i++)sum+=sq(a[i]-b[i])
  return Math.sqrt(sum/labels.length)
}
