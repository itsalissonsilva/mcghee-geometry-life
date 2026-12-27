import {Worker,isMainThread,workerData} from 'node:worker_threads'
import {existsSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {availableParallelism} from 'node:os'
import {program,grow,draws,count,cap} from './grammar.mjs'
import {stride,traits,encode} from './traits.mjs'
import {cluster} from './cluster.mjs'
import {path,hash,write,inputs,seal,verify} from './files.mjs'

if(!isMainThread){
  const {data,part,workers}=workerData,rows=new Uint8Array(data)
  for(let i=part;i<draws;i+=workers){
    for(let j=i*16;j<i*16+16;j++)encode(grow(program(j+1)),rows,j*stride)
  }
}else if(existsSync(path('archive/manifest.json'))){
  console.log('Verified existing search',verify().seal)
}else{
  const src=inputs(['grammar.mjs','traits.mjs','cluster.mjs','run.mjs','files.mjs','../blind/measure.mjs','../recovery/motion.mjs'])
  const data=new SharedArrayBuffer(count*stride),rows=new Uint8Array(data)
  const workers=Math.min(5,availableParallelism())
  console.time('search')
  await Promise.all(Array.from({length:workers},(_,part)=>new Promise((resolve,reject)=>{
    new Worker(new URL(import.meta.url),{workerData:{data,part,workers}}).on('error',reject)
      .on('exit',code=>code?reject(Error('Worker '+code)):resolve())
  })))
  let sites=0
  const capped=Array(16).fill(0),ids=[]
  for(let i=0;i<count;i++){
    if(!rows[i*stride])throw Error('Unwritten row')
    sites+=1+rows[i*stride]
    if(rows[i*stride+1]===255)capped[i%16]++
    else ids.push(i+1)
  }
  console.timeLog('search',{sites,complete:ids.length,capped})
  const matrix=new Float32Array(ids.length*traits.length)
  let offset=0
  for(const id of ids)for(let j=2;j<stride;j++)matrix[offset++]=rows[(id-1)*stride+j]/255
  const {labels,groups,diagnostics}=cluster(matrix,traits.length,{k:16,maxIterations:200})
  ids.forEach((id,i)=>rows[(id-1)*stride+1]=labels[i])
  for(const g of groups)g.medoid=ids[g.medoid]
  if(JSON.stringify(src)!==JSON.stringify(inputs(Object.keys(src))))throw Error('Sources changed')
  const archive='archive/forms.gz',b=gzipSync(rows,{level:7})
  write(archive,b)
  const m=seal('archive/manifest.json',{draws,count,cap,sites,complete:ids.length,capped,traits,groups,diagnostics,inputs:src,outputs:{[archive]:hash(b)}})
  console.timeEnd('search')
  console.log(m.seal,diagnostics)
}
