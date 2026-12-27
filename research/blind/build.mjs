import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {path,source,read,checkArchive} from './files.mjs'
const manifest=checkArchive()
const out=name=>path('../../dist/research/'+name)
mkdirSync(out(''),{recursive:true})
function wrap(name){
  const names=[]
  const part=source(name+'.mjs').trim()
    .replace(/^import (\{.*\}) from '.*\/(\w+)\.mjs'$/gm,(_,keys,lib)=>'const '+keys+'=lib_'+lib)
    .replace(/^export (const|function) (\w+)/gm,(_,type,key)=>{names.push(key);return type+' '+key})
  return 'const lib_'+name.split('/').at(-1)+'=(()=>{\n'+part+'\nreturn {'+names.join(',')+'}\n})()'
}
// Small archive first. The full screen data and references are loaded independently.
const packed=gunzipSync(read('archive/extended.gz')).toString('base64')
const base=['// Generated with node research/blind/build.mjs','(function(){','"use strict"',
  ...['../recovery/motion','../recovery/grammar','../recovery/render','sample','measure'].map(wrap),
  'const motion=lib_motion,grammar=lib_grammar,render=lib_render,sample=lib_sample,measure=lib_measure',
  'const meta='+JSON.stringify(manifest),'const ids='+source('archive/ids.json'),
  'const packed="'+packed+'"','const template='+JSON.stringify(source('template.html')),
  source('../recovery/view.js'),source('plot.js'),source('ui.js'),'})()'].join('\n')
const separate=['(function(){','"use strict"',...['../recovery/benchmarks','measure','reveal'].map(wrap),
  'window.atlasReferences=lib_reveal.references','})()'].join('\n')
const test={}
new Function('window','document',base)(test,{getElementById:()=>null})
new Function('window',separate)(test)
if(!test.openAtlas||!test.atlasReferences)throw Error('Missing atlas entry point')
writeFileSync(out('blind.js'),base)
writeFileSync(out('compare.js'),separate)
copyFileSync(path('blind.css'),out('blind.css'))
copyFileSync(path('archive/screen.gz'),out('blind.bin'))
const icons=source('../../dist/index.html').match(/<svg [^>]*class="icons"[\s\S]*?<\/svg>/)[0]
mkdirSync(path('preview'),{recursive:true})
const raw=gunzipSync(read('archive/screen.gz')).toString('base64')
writeFileSync(path('preview/Research.html'),`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Blind morphospace | The Geometry of Possible Life</title>
<style>${source('../../dist/style.css')}\n${source('blind.css')}\n#atlas .ab-links,#ab-stage a{display:none}</style>
</head><body>${icons}<main class="wrap"><section id="atlas" aria-labelledby="ab-title"></section></main>
<script id="ab-binary" type="application/octet-stream">${raw}</script>
<script id="ab-offline" type="text/plain">${separate}</script>
<script>${base}\nwindow.openAtlas();window.addEventListener('hashchange',window.openAtlas)</script></body></html>`)
console.log('Built atlas',manifest.seal)
