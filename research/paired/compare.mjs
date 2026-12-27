// Only a completed, sealed blind run is eligible for comparisons.
import {Worker,isMainThread,workerData} from 'node:worker_threads'
import {availableParallelism} from 'node:os'
import {existsSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {program,grow,count,draws} from './grammar.mjs'
import {stride,encode} from './traits.mjs'
import {audit,thresholds,criteria,cutoff} from './audit.mjs'
import {raw,hash,inputs,seal,verify,write,path} from './files.mjs'

const types=['crab','human']
if(!isMainThread){
  const {data,rows,part,workers}=workerData
  const scores=new Uint16Array(data),forms=new Uint8Array(rows),check=new Uint8Array(stride)
  for(let i=part;i<draws;i+=workers)for(let j=i*16;j<i*16+16;j++){
    const trace=grow(program(j+1)),k=j*stride
    encode(trace,check,0)
    for(let t=0;t<stride;t++){
      if(t===1?(check[1]===255)!==(forms[k+1]===255):check[t]!==forms[k+t])
        throw Error('Replay mismatch '+(j+1))
    }
    if(trace.capped)continue
    const result=audit(trace)
    for(const [t,type] of types.entries()){
      const {score,pass,parts}=result[type]
      if(!(score>=0&&score<=1)||parts.some(x=>!(x>=0&&x<=1)))throw Error('Invalid comparison '+(j+1))
      scores[j*2+t]=Math.round(32767*score)|(pass?32768:0)
    }
  }
}else{
  const m=verify(),file='archive/comparisons.json'
  if(existsSync(path(file))){
    if(verify(file).blind!==m.seal)throw Error('Different source archive')
    console.log('Verified existing comparisons')
  }else{
    const src=inputs(['audit.mjs','compare.mjs'])
    console.time('replay and compare')
    const rows=new SharedArrayBuffer(count*stride),forms=new Uint8Array(rows)
    forms.set(gunzipSync(raw('archive/forms.gz')))
    const data=new SharedArrayBuffer(count*4),scores=new Uint16Array(data)
    const workers=Math.min(4,availableParallelism())
    await Promise.all(Array.from({length:workers},(_,part)=>new Promise((resolve,reject)=>{
      new Worker(new URL(import.meta.url),{workerData:{data,rows,part,workers}}).on('error',reject)
        .on('exit',code=>code?reject(Error('Worker '+code)):resolve())
    })))
    const results={}
    for(const [t,type] of types.entries()){
      let top=0,high=-1,passes=0
      const byMask=Array(16).fill(0),byCluster=Array(m.groups.length).fill(0),unique=new Set()
      for(let i=0;i<count;i++){
        const label=forms[stride*i+1]
        if(label===255)continue
        const s=scores[2*i+t]
        if(s>high){high=s;top=i+1}
        if(s&32768){passes++;byMask[i%16]++;byCluster[label]++;unique.add(i>>4)}
      }
      results[type]={passes,basePrograms:unique.size,byMask,byCluster,top,high:high&32767}
    }
    if(JSON.stringify(src)!==JSON.stringify(inputs(Object.keys(src)))||verify().seal!==m.seal)throw Error('Inputs changed')
    const archive='archive/scores.gz',b=gzipSync(new Uint8Array(data))
    write(archive,b)
    seal(file,{blind:m.seal,results,criteria,thresholds,cutoff,inputs:src,outputs:{[archive]:hash(b)}})
    console.timeEnd('replay and compare')
    console.log(results)
  }
}
