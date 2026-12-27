import {parentPort} from 'node:worker_threads'
import {sample} from './sample.mjs'
import {grow} from '../recovery/grammar.mjs'
import {measure,encode,fields} from './measure.mjs'
parentPort.on('message',({ids,cap,from,count,index})=>{
  const rows=new Uint16Array(count*fields)
  for(let i=0;i<count;i++){
    const id=ids?ids[i]:from+i
    try{
      encode(rows,i,measure(grow(sample(id),1,cap)))
    }catch(error){
      throw Error('Program '+id+' failed at '+cap+' sites. '+error.message)
    }
  }
  parentPort.postMessage({rows,index},[rows.buffer])
})
