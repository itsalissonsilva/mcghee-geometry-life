import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
export const path=f=>new URL(f,import.meta.url)
export const raw=f=>readFileSync(path(f))
export const source=f=>raw(f).toString('utf8').replaceAll('\r\n','\n')
export const hash=b=>createHash('sha256').update(b).digest('hex')
export function inputs(names){
  return Object.fromEntries(names.map(f=>[f,hash(source(f))]))
}
export function write(f,b){
  mkdirSync(new URL('.',path(f)),{recursive:true})
  writeFileSync(path(f),b)
}
export function seal(file,body){
  const manifest={...body,seal:hash(JSON.stringify(body))}
  write(file,JSON.stringify(manifest,null,2)+'\n')
  return manifest
}
export function verify(file='archive/manifest.json'){
  const data=JSON.parse(source(file)),{seal,...body}=data
  if(hash(JSON.stringify(body))!==seal)throw Error('Invalid seal '+file)
  for(const [f,d] of Object.entries(body.inputs))if(hash(source(f))!==d)throw Error('Changed source '+f)
  for(const [f,d] of Object.entries(body.outputs))if(hash(raw(f))!==d)throw Error('Changed output '+f)
  return data
}
