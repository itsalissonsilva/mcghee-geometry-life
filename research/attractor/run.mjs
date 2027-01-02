import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {availableParallelism} from 'node:os'
import {Worker,isMainThread,parentPort} from 'node:worker_threads'
import {gunzipSync,gzipSync} from 'node:zlib'
import {plan,archive,columns,batch,probes} from './protocol.mjs'

const file=name=>new URL(name,import.meta.url)
if(!isMainThread){
  parentPort.on('message',job=>parentPort.postMessage([job.index,batch(job)]))
}else{
  const data=archive()
  const jobs=[],results=[]
  for(const id of [plan.focal,...data.controls]){
    data.replay(id)
    for(const shock of plan.shocks){
      jobs.push({index:jobs.length,id,shock,focalVector:data.start.v,
        trials:id===plan.focal?plan.focalTrials:plan.controlTrials})
    }
  }
  console.log(jobs.length,'batches with',data.controls.length,'matched controls')
  const check=process.argv.includes('--check')
  const save=(name,text,compressed=false)=>{
    const f=file(name)
    if(check||existsSync(f)){
      const raw=readFileSync(f)
      assert.ok((compressed?gunzipSync(raw):raw).equals(Buffer.from(text)),name+' differs')
    }else writeFileSync(f,compressed?gzipSync(text,{level:9}):text)
  }
  const interventions=probes(data)
  let next=0,done=0
  const work=()=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url))
    worker.on('error',reject)
    function send(){
      if(next<jobs.length)worker.postMessage(jobs[next++])
      else worker.terminate().then(resolve,reject)
    }
    worker.on('message',([index,rows])=>{
      results[index]=rows
      if(++done%12===0)console.log(done,'of',jobs.length)
      send()
    })
    send()
  })
  await Promise.all(Array.from({length:Math.min(6,availableParallelism())},work))
  assert.equal(done,jobs.length)
  assert.equal(archive().comparison,data.comparison)
  save('probes.csv',interventions)
  save('paths.csv.gz',columns.join(',')+'\n'+results.join(''),true)
  console.log('Complete',jobs.reduce((a,j)=>a+j.trials,0),'paths')
}
