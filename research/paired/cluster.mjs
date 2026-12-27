// Rows have equal weight. Every column has already been mapped to [0,1].
// k is the requested resolution for browsing a continuous distribution.
const starts=3, pilotLimit=8192, pilotIterations=12

function stream(){
  let x=0x4d3c2b1a
  return ()=>{
    x^=x<<13
    x^=x>>>17
    x^=x<<5
    return (x>>>0)/4294967296
  }
}

function distance2(x,p,y,q,d){
  let total=0
  for(let j=0;j<d;j++){
    const difference=x[p+j]-y[q+j]
    total+=difference*difference
  }
  return total
}

// k-means++ on all rows so even a rare trait combination can seed a group.
function seed(x,d,k,random){
  const n=x.length/d
  const centers=new Float64Array(k*d), nearest=new Float64Array(n).fill(Infinity)
  let row=Math.floor(random()*n)
  for(let c=0;c<k;c++){
    centers.set(x.subarray(row*d,(row+1)*d),c*d)
    if(c+1===k)break
    let mass=0
    for(let i=0;i<n;i++){
      nearest[i]=Math.min(nearest[i],distance2(x,i*d,centers,c*d,d))
      mass+=nearest[i]
    }
    if(!mass)return centers.slice(0,(c+1)*d)
    const threshold=random()*mass
    let partial=0
    for(let i=0;i<n;i++){
      partial+=nearest[i]
      if(partial>threshold){row=i;break}
    }
  }
  return centers
}

// One deterministic reservoir shared by the pilot runs.
function pilotRows(x,d,random){
  if(x.length<=pilotLimit*d)return x
  const pilot=x.slice(0,pilotLimit*d)
  for(let i=pilotLimit;i<x.length/d;i++){
    const slot=Math.floor(random()*(i+1))
    if(slot<pilotLimit)pilot.set(x.subarray(i*d,(i+1)*d),slot*d)
  }
  return pilot
}

function assign(x,d,centers,labels,sums,sizes){
  let cost=0,changed=0
  if(labels){sums.fill(0);sizes.fill(0)}
  for(let i=0,p=0;p<x.length;i++,p+=d){
    let best=Infinity,group=0
    for(let c=0,q=0;q<centers.length;c++,q+=d){
      const delta=distance2(x,p,centers,q,d)
      if(delta<best){best=delta;group=c}
    }
    cost+=best
    if(!labels)continue
    if(group!==labels[i])changed++
    labels[i]=group
    sizes[group]++
    const q=group*d
    for(let j=0;j<d;j++)sums[q+j]+=x[p+j]
  }
  return {changed,cost}
}

function refine(x,d,centers,limit){
  const labels=new Uint8Array(x.length/d).fill(255)
  const sums=new Float64Array(centers.length),sizes=new Uint32Array(centers.length/d)
  let changed,iterations=0
  do{
    changed=assign(x,d,centers,labels,sums,sizes).changed
    iterations++
    // Leave empty pilot groups in place for the full pass.
    for(let c=0;c<sizes.length;c++){
      if(!sizes[c])continue
      const q=c*d
      for(let j=0;j<d;j++)centers[q+j]=sums[q+j]/sizes[c]
    }
  }while(changed&&iterations<limit)
  return {centers,labels,sizes,iterations,changed}
}

function summarize(x,d,fit,requestedK,pilotSize){
  const {centers,labels,sizes,iterations,changed}=fit
  const n=labels.length,groups=[]
  const mean=new Float64Array(d)
  for(let c=0;c<sizes.length;c++){
    if(!sizes[c])continue
    const size=sizes[c],center=Array.from(centers.subarray(c*d,(c+1)*d))
    groups.push({index:c,size,center,medoid:-1,rms:0,silhouetteSq:0})
    for(let j=0;j<d;j++)mean[j]+=size*center[j]/n
  }
  const loss=new Float64Array(sizes.length)
  const best=new Float64Array(sizes.length).fill(Infinity)
  const medoid=new Uint32Array(sizes.length)
  let residual=0,total=0
  for(let i=0;i<n;i++){
    const c=labels[i],delta=distance2(x,i*d,centers,c*d,d)
    // The row nearest its centroid minimizes summed squared distances to members.
    if(delta<best[c]){medoid[c]=i;best[c]=delta}
    loss[c]+=delta
    residual+=delta
    total+=distance2(x,i*d,mean,0,d)
  }

  // Exact silhouette for squared Euclidean dissimilarity. The mean squared
  // distance to a group is the distance squared to its center plus its variance.
  // Remove the self comparison from the within-group denominator.
  const silhouette=new Float64Array(sizes.length)
  let sum=0
  if(groups.length>1)for(let i=0;i<n;i++){
    const c=labels[i]
    if(sizes[c]===1)continue
    let a=0,b=Infinity
    for(let j=0;j<sizes.length;j++){
      if(!sizes[j])continue
      const delta=distance2(x,i*d,centers,j*d,d)+loss[j]/sizes[j]
      if(c===j)a=delta*sizes[j]/(sizes[j]-1)
      else b=Math.min(b,delta)
    }
    const score=(b-a)/(Math.max(a,b)||1)
    silhouette[c]+=score
    sum+=score
  }
  for(const g of groups){
    g.medoid=medoid[g.index]
    g.rms=Math.sqrt(loss[g.index]/(g.size*d))
    g.silhouetteSq=silhouette[g.index]/g.size
  }
  groups.sort((a,b)=>b.size-a.size||a.medoid-b.medoid)
  const remap=new Uint8Array(sizes.length)
  groups.forEach((g,i)=>{remap[g.index]=i;g.index=i})
  for(let i=0;i<n;i++)labels[i]=remap[labels[i]]
  return {labels,groups,diagnostics:{
    requestedK,k:groups.length,starts,pilotRows:pilotSize,pilotIterations,
    iterations,changed,converged:changed===0,
    rms:Math.sqrt(residual/(n*d)),silhouetteSq:sum/n,
    explained:total?1-residual/total:0
  }}
}

export function cluster(matrix,dimensions,options={}){
  const {k=16,maxIterations=100}=options
  if(!(matrix instanceof Float32Array))throw TypeError('Expected a Float32Array')
  if(!Number.isInteger(dimensions)||dimensions<1||!matrix.length||matrix.length%dimensions)
    throw RangeError('Expected complete nonempty rows')
  if(!Number.isInteger(k)||k<1||k>255)throw RangeError('Expected 1 to 255 groups')
  if(!Number.isInteger(maxIterations)||maxIterations<1)throw RangeError('Invalid iteration limit')
  for(let i=0;i<matrix.length;i++){
    if(!(matrix[i]>=0&&matrix[i]<=1))throw RangeError('Expected normalized finite traits')
  }
  const random=stream(),pilot=pilotRows(matrix,dimensions,random)
  let best=Infinity,chosen
  for(let i=0;i<starts;i++){
    const centers=seed(matrix,dimensions,k,random)
    refine(pilot,dimensions,centers,pilotIterations)
    const {cost}=assign(matrix,dimensions,centers)
    if(cost<best){best=cost;chosen=centers}
  }
  const fit=refine(matrix,dimensions,chosen,maxIterations)
  return summarize(matrix,dimensions,fit,k,pilot.length/dimensions)
}
