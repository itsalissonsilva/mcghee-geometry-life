import {measure,labels} from '../blind/measure.mjs'

// Evaluate geometry in the seed frame. The mask and rule values never enter.
export const traits=[...labels.slice(0,4),'Fork density','Join density',...labels.slice(6),
  'Reflection','Free ends','Radius concentration','Radial spread','Junction span','Volume balance']
export const stride=traits.length+2

export function traitsOf(trace){
  const {nodes,links}=trace,n=nodes.length
  const v=measure(trace).v
  const degree=new Uint16Array(n)
  let cx=0,cy=0,cz=0,s=0,s2=0,px=0,py=0,pz=0
  for(const {p:[a,b,c],r,parent} of nodes){
    cx+=a;cy+=b;cz+=c
    const mass=r**3
    s+=mass;s2+=mass*mass
    px+=a*mass;py+=b*mass;pz+=c*mass
    if(parent>=0)degree[parent]++
  }
  for(const [i,j] of links){degree[i]++;degree[j]++}
  cx/=n;cy/=n;cz/=n
  let ends=0,sum=0,max=0,err=0,forks=0,fx=0,fy=0,fz=0,fs=0
  for(let i=0;i<n;i++){
    const {p:[x,y,z],r}=nodes[i]
    const d=(x-cx)**2+(y-cy)**2+(z-cz)**2
    if(!degree[i])ends++
    if(degree[i]>1){
      forks++;fx+=x;fy+=y;fz+=z;fs+=x*x+y*y+z*z
    }
    sum+=d;max=Math.max(max,d)
    let best=4*x*x
    if(best>0)for(let j=0;j<n;j++){
      const {p,r:b}=nodes[j],dx=x+p[0]
      if(dx*dx>=best)continue
      const e=dx*dx+(y-p[1])**2+(z-p[2])**2+(r-b)**2
      if(e<best)best=e
      if(best===0)break
    }
    err+=best
  }
  const fvar=forks<2?0:Math.max(0,fs/forks-(fx*fx+fy*fy+fz*fz)/forks**2)
  v.push(1/(1+Math.sqrt(err/sum)*2),Math.log2(1+ends)/8,1-s*s/(n*s2),Math.sqrt(sum/n/max),
    Math.sqrt(fvar/max),1-Math.hypot(px/s-cx,py/s-cy,pz/s-cz)/Math.sqrt(max))
  return v.map(a=>Math.min(1,Math.max(0,a)))
}

// Byte 0 stores count minus one. Byte 1 reserves 255 for incomplete runs.
export function encode(trace,data,k){
  data[k]=trace.nodes.length-1
  data[k+1]=trace.capped?255:0
  let j=k+2
  for(const a of traitsOf(trace)){
    if(!Number.isFinite(a))throw Error('Invalid trait')
    data[j++]=Math.round(a*255)
  }
}
