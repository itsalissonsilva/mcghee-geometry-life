import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const cwd=fileURLToPath(new URL('.',import.meta.url))
const run=(cmd,...args)=>execFileSync(cmd,args,{cwd,stdio:'inherit'})
const binary=process.platform==='win32'?'runs/geometry.exe':'runs/geometry'
run(process.execPath,'geometry-input.mjs')
run('rustc','-O','--edition=2021','geometry.rs','-o',binary)
run(fileURLToPath(new URL(binary,import.meta.url)))
run(process.execPath,'distribute.mjs')
