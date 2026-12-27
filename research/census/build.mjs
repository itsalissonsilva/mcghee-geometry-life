import {readFileSync, mkdirSync, writeFileSync, copyFileSync, existsSync} from 'node:fs'
const path = name => new URL(name,import.meta.url)
const out = name => path('../../dist/research/'+name)
mkdirSync(out(''),{recursive:true})
const read = name => readFileSync(path(name),'utf8').trim().replaceAll('\r\n','\n')
// A classic, lazy script keeps the local preview usable even from file URLs.
const source = ['grammar.mjs','replay.mjs','membership.mjs','viewer.js','geometry-ui.js','ui.js']
  .map(name=>read(name).replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n\n')
const bundle = '// Generated with node research/census/build.mjs\n(function(){\n"use strict"\n'+
  'const censusData = '+read('census.json')+'\nconst shapes = '+read('geometry.json')+
  '\nconst template = '+JSON.stringify(read('template.html'))+'\n'+source+'\n})()\n'
new Function(bundle)
if(existsSync(path('runs/membership.bin.gz')))copyFileSync(path('runs/membership.bin.gz'),out('membership.bin'))
const packed = readFileSync(out('membership.bin'))
writeFileSync(out('census.js'),bundle)
copyFileSync(path('census.css'),out('census.css'))

// Keep an offline copy for review without a running HTTP server.
mkdirSync(path('runs/'),{recursive:true})
const icons = read('../../dist/index.html').match(/<svg [^>]*class="icons"[\s\S]*?<\/svg>/)[0]
const offline = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Growth census | The Geometry of Possible Life</title>
<style>${read('../../dist/style.css')}\n${read('census.css')}</style></head>
<body>${icons}<main class="wrap"><section id="research" aria-labelledby="census-title"></section></main>
<script id="rs-packed" type="application/octet-stream">${packed.toString('base64')}</script>
<script>${bundle}\nwindow.openCensus();window.addEventListener('hashchange',window.openCensus)</script>
</body></html>`
writeFileSync(path('runs/Research.html'),offline)
