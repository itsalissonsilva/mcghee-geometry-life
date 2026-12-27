import {fields} from './measure.mjs'

export function controls(n,size){
  const perm=Uint32Array.from({length:n},(_,i)=>i+1)
  let s=0x43a9d34b
  for(let i=0;i<size;i++){
    s^=s<<13;s^=s>>>17;s^=s<<5
    const r=i+Math.floor((s>>>0)/4294967296*(n-i))
    const tmp=perm[r];perm[r]=perm[i];perm[i]=tmp
  }
  return Array.from(perm.subarray(0,size))
}
export function select(screen,control,take){
  const withheld=new Set(control),cells=new Map()
  for(let off=0,id=1;off<screen.length;off+=fields,id++){
    if(withheld.has(id))continue
    let key=0
    for(let k=4;k<fields;k++)key=key*6+Math.floor(screen[off+k]*6/65536)
    const best=cells.get(key)
    if(best===undefined||screen[off+3]>screen[best+3])cells.set(key,off)
  }
  const pool=Uint32Array.from(cells.values())
  if(pool.length<take)throw Error('Insufficient occupied cells')
  const ids=[],near=new Float64Array(pool.length).fill(Infinity)
  let next=0
  for(let j=1;j<pool.length;j++)if(screen[pool[j]+3]>screen[pool[next]+3])next=j
  while(ids.length<take){
    const a=pool[next]
    ids.push(a/fields+1)
    near[next]=-1
    let largest=-1
    for(let j=0;j<pool.length;j++){
      if(near[j]<0)continue
      const b=pool[j]
      let d=0
      for(let k=4;k<fields;k++){
        const delta=screen[a+k]-screen[b+k]
        d+=delta*delta
        if(d>=near[j])break
      }
      if(d<near[j])near[j]=d
      if(near[j]>largest){next=j;largest=near[j]}
    }
  }
  return {ids,cells:pool.length}
}
