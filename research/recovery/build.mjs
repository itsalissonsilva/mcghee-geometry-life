import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from 'node:fs'
const file=name=>new URL(name,import.meta.url)
const read=name=>readFileSync(file(name),'utf8').trim().replaceAll('\r\n','\n')
const out=name=>file('../../dist/research/'+name)
mkdirSync(out(''),{recursive:true})
const nameOf=name=>name==='motion'?'vectors':name
function wrap(name){
  const names=[]
  const source=read(name+'.mjs')
    .replace(/^import (\{.*\}) from '\.\/(\w+)\.mjs'$/gm,(_,keys,module)=>'const '+keys+'='+nameOf(module))
    .replace(/^export (const|function) (\w+)/gm,(_,type,key)=>{names.push(key);return type+' '+key})
  return 'const '+nameOf(name)+'=(()=>{\n'+source+'\nreturn {'+names.join(',')+'}\n})()'
}
const bundle=['// Generated with node research/recovery/build.mjs','(function(){','"use strict"',
  ...['motion','grammar','fit','evaluate','benchmarks','render','traits'].map(wrap),
  'const template='+JSON.stringify(read('template.html')),read('view.js'),read('ui.js'), '})()'].join('\n')
new Function(bundle)
writeFileSync(out('recovery.js'),bundle)
copyFileSync(file('recovery.css'),out('recovery.css'))
const icons=read('../../dist/index.html').match(/<svg [^>]*class="icons"[\s\S]*?<\/svg>/)[0]
mkdirSync(file('preview'),{recursive:true})
writeFileSync(file('preview/Research.html'),`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Recovering growth rules | The Geometry of Possible Life</title>
<style>${read('../../dist/style.css')}\n${read('recovery.css')}\n#recovery .gr-history{display:none}</style>
</head><body>${icons}<main class="wrap"><section id="recovery" aria-labelledby="gr-title"></section></main>
<script>${bundle}\nwindow.openRecovery();window.addEventListener('hashchange',window.openRecovery)</script></body></html>`)
