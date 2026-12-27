// Column frames. A rule operates in its parent's coordinates.
export const add=(a,b,s=1)=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]]
export const sub=(a,b)=>add(a,b,-1)
export const mul=(a,k)=>a.map(x=>x*k)
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const norm=a=>Math.hypot(...a)
export const unit=a=>mul(a,1/(norm(a)||1))
export const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
export const apply=(F,v)=>add(add(mul(F[0],v[0]),F[1],v[1]),F[2],v[2])
export const local=(F,v)=>F.map(u=>dot(u,v))
export const times=(F,Q)=>Q.map(v=>apply(F,v))
export const I=[[1,0,0],[0,1,0],[0,0,1]]
export const inverse=F=>I.map(v=>local(F,v))
export const angle=R=>Math.acos(Math.min(1,Math.max(-1,(R[0][0]+R[1][1]+R[2][2]-1)/2)))
export function orthogonal(F){
  const x=unit(F[0]), z=unit(cross(x,F[1]))
  if(norm(x)<.9||norm(z)<.9)throw Error('Singular frame')
  return [x,cross(z,x),z]
}
export function rotate(v,axis,theta){
  const c=Math.cos(theta)
  return add(add(mul(v,c),cross(axis,v),Math.sin(theta)),axis,dot(axis,v)*(1-c))
}
export function turn(axis,theta){
  return I.map(v=>rotate(v,axis,theta))
}

// A rigid displacement between consecutive stations. Fractional steps
// interpolate position and orientation together, including translations.
export function motion(a,b){
  const Q=times(b.F,inverse(a.F)), theta=angle(Q)
  const d=sub(b.p,apply(Q,a.p))
  if(theta<1e-7)return {theta:0,d}
  let axis=[Q[1][2]-Q[2][1],Q[2][0]-Q[0][2],Q[0][1]-Q[1][0]]
  if(norm(axis)<1e-8)axis=Q.map((v,k)=>add(v,I[k])).sort((a,b)=>norm(b)-norm(a))[0]
  axis=unit(axis)
  const drift=mul(axis,dot(d,axis))
  const v=sub(d,drift)
  const center=mul(add(v,cross(axis,v),1/Math.tan(theta/2)),.5)
  return {theta,axis,drift,center}
}
export function shift(pose,m,s){
  if(!s||!m)return pose
  if(!m.theta)return {...pose,p:add(pose.p,m.d,s)}
  const R=turn(m.axis,s*m.theta)
  return {...pose,p:add(add(m.center,apply(R,sub(pose.p,m.center))),m.drift,s),F:times(R,pose.F)}
}
