import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
export const path=name=>new URL(name,import.meta.url)
export const read=name=>readFileSync(path(name))
export const source=name=>read(name).toString('utf8').replaceAll('\r\n','\n')
export const digest=b=>createHash('sha256').update(b).digest('hex')
export function fingerprint(){
  return Object.fromEntries(['sample.mjs','../recovery/motion.mjs','../recovery/grammar.mjs',
    'measure.mjs','selection.mjs','worker.mjs','run.mjs','files.mjs'].map(f=>[f,digest(source(f))]))
}
export function checkArchive(){
  const manifest=JSON.parse(source('archive/manifest.json'))
  const {seal,...body}=manifest
  if(digest(JSON.stringify(body))!==seal)throw Error('Inconsistent archive manifest')
  if(JSON.stringify(body.inputs)!==JSON.stringify(fingerprint()))throw Error('Discovery sources have changed')
  for(const [file,hash] of Object.entries(body.outputs)){
    if(digest(read('archive/'+file))!==hash)throw Error('Changed archive file '+file)
  }
  return manifest
}
