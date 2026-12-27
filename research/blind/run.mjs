import {Worker} from 'node:worker_threads'
import {availableParallelism,endianness} from 'node:os'
import {mkdirSync,existsSync,writeFileSync,renameSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {path,read,digest,fingerprint,checkArchive} from './files.mjs'
import {structures} from './sample.mjs'
import {labels,fields} from './measure.mjs'
import {controls,select} from './selection.mjs'

if(endianness()!=='LE')throw Error('Little-endian host required')
if(structures.length!==73)throw Error('Check the structural enumeration')
if(existsSync(path('archive/manifest.json'))){
  console.log('Archive is already frozen',checkArchive().seal)
  process.exit(0)
}
const inputs=fingerprint(),dir='work/'+digest(JSON.stringify(inputs)).slice(0,20)+'/'
mkdirSync(path(dir),{recursive:true})
const size=4096*structures.length,t0=performance.now()
const control=controls(size,300)
const concurrency=Math.min(5,Math.max(1,availableParallelism()-2))
const workers=Array.from({length:concurrency},()=>new Worker(path('worker.mjs')))
function progress(...msg){console.log(Math.round((performance.now()-t0)/100)/10+'s',...msg)}
async function stage(cap,count,ids=null){
  const rows=new Uint16Array(count*fields)
  const block=ids?100:2048
  const total=Math.ceil(count/block)
  let cursor=0,done=0
  const name=i=>dir+cap+'-'+i+'.bin'
  const accept=(index,buf)=>{
    if(buf.byteLength!==2*fields*Math.min(block,count-index*block))throw Error('Bad checkpoint')
    rows.set(buf,index*block*fields)
    done++
    if(done===1||done%10===0||done===total)progress('cap',cap,'chunks',done,'/',total)
  }
  await Promise.all(workers.map(w=>new Promise((resolve,reject)=>{
    function next(){
      while(cursor<total){
        const index=cursor++,start=index*block,end=Math.min(start+block,count)
        if(existsSync(path(name(index)))){
          const b=read(name(index))
          accept(index,new Uint16Array(b.buffer,b.byteOffset,b.byteLength/2))
          continue
        }
        w.postMessage({ids:ids?.slice(start,end),cap,from:start+1,count:end-start,index})
        return
      }
      w.off('message',recv)
      w.off('error',reject)
      resolve()
    }
    function recv({index,rows}){
      const tmp=path(name(index)+'.tmp')
      writeFileSync(tmp,rows)
      renameSync(tmp,path(name(index)))
      accept(index,rows)
      next()
    }
    w.on('message',recv)
    w.once('error',reject)
    next()
  })))
  let sites=0,capped=0,linked=0,branched=0
  for(let i=0;i<rows.length;i+=fields){
    const n=rows[i]&32767
    if(n<2||n>cap||rows[i+1]*2>n-1||rows[i+2]>=n)throw Error('Invalid row')
    sites+=n
    capped+=rows[i]>>>15
    linked+=Number(rows[i+2]>0)
    branched+=Number(rows[i+1]>0)
  }
  const summary={cap,count,sites,capped,linked,branched}
  progress('stage complete',summary)
  return {rows,summary}
}
try{
  progress('Starting',size,'programs with',concurrency,'workers')
  const a=await stage(256,size)
  const elite=select(a.rows,control,2700)
  const ids=[...elite.ids,...control]
  if(new Set(ids).size!==3000)throw Error('Repeated second stage IDs')
  progress('Selected from',elite.cells,'occupied cells plus',control.length,'controls')
  const b=await stage(8192,ids.length,ids)
  if(JSON.stringify(inputs)!==JSON.stringify(fingerprint()))throw Error('Source change during run')
  const outputs={}
  mkdirSync(path('archive'),{recursive:true})
  function save(name,data){
    writeFileSync(path('archive/'+name),data)
    outputs[name]=digest(data)
  }
  save('screen.gz',gzipSync(a.rows,{level:6}))
  save('extended.gz',gzipSync(b.rows,{level:6}))
  save('ids.json',JSON.stringify(ids)+'\n')
  const body={format:1,inputs,outputs,structures:structures.length,draws:4096,labels,fields,
    screen:a.summary,extended:b.summary,cells:elite.cells,diverse:elite.ids.length,controls:control.length}
  const seal=digest(JSON.stringify(body))
  writeFileSync(path('archive/manifest.json'),JSON.stringify({...body,seal},null,2)+'\n')
  progress('Frozen',checkArchive().seal)
}finally{await Promise.all(workers.map(w=>w.terminate()))}
