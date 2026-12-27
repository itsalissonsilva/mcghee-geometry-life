// IDs in one cycle reach the same rooted, undirected edge set.
// For each program the three byte planes give the distance to the
// smallest ID in its group. Insert it immediately after that ID.
export function decodeMembership(bytes,total,unique) {
  if(bytes.length!==total*3)throw Error('Incomplete membership index')
  const links=new Uint32Array(total+1)
  let n=0
  for(let i=0;i<total;i++){
    const distance=bytes[i]+(bytes[i+total]<<8)+(bytes[i+2*total]<<16)
    const id=i+1, root=id-distance
    if(root<1)throw Error('Bad program reference')
    if(!distance){
      links[id]=id
      n++
    }else{
      links[id]=links[root]
      links[root]=id
    }
  }
  if(n!==unique)throw Error('Membership count mismatch')
  return links
}

export function membersOf(links,id) {
  const ids=[]
  let j=id
  do{
    ids.push(j)
    j=links[j]
  }while(j!==id)
  return ids.sort((a,b)=>a-b)
}

// Match the displayed pose of another generator using exact, doubled edge
// midpoints. Each midpoint has one odd coordinate, which specifies its axis.
export function matchingPose(reference,other,rotations) {
  const key=(a,b,c)=>a*1024+b*32+c
  const expected=new Set(reference.map(([x,y,z,u,v,w])=>key(x+u,y+v,z+w)))
  const points=other.map(([x,y,z,u,v,w])=>[x+u,y+v,z+w,-x-u,-y-v,-z-w])
  for(const [i,j,k] of rotations){
    if(points.every(p=>expected.has(key(p[i],p[j],p[k])))){
      const actual=new Set(points.map(p=>key(p[i],p[j],p[k])))
      if(actual.size===expected.size)return [i,j,k]
    }
  }
  throw Error('Programs have different segment sets')
}
