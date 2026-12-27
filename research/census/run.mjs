import {availableParallelism} from 'node:os'
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads'
import {createHash} from 'node:crypto'
import {readFileSync, mkdirSync, writeFileSync, renameSync, existsSync} from 'node:fs'
import {gzipSync, gunzipSync} from 'node:zlib'
import {strict as assert} from 'node:assert'
import {structures, enumerate} from './grammar.mjs'
import {STRIDE, DEPTH, instrument} from './measure.mjs'
import {counts, count} from './counts.mjs'

const here = file => new URL(file, import.meta.url)
const list = structures()
const fingerprint = createHash('sha256')
for (const file of ['grammar.mjs','measure.mjs','counts.mjs','run.mjs']) {
  fingerprint.update(readFileSync(here(file),'utf8').replaceAll('\r\n','\n'))
}
const version = fingerprint.digest('hex').slice(0,16)
const folder = here('./runs/' + version + '/')
const path = i => new URL(i + '.bin.gz', folder)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

function processStructure(i) {
  const s = list[i], expected = count(s), tmp = new URL(i + '.tmp', folder)
  const bytes = Buffer.alloc(expected * STRIDE)
  const grow = instrument(s)
  let seen = 0, weight = 0
  enumerate(s, (d,r,w) => {
    grow(d,r,w,bytes,STRIDE * seen++)
    weight += w
  })
  assert.equal(seen,expected)
  assert.equal(weight,6 ** s.e * 24 ** (s.e-s.n+1))
  writeFileSync(tmp, gzipSync(bytes, {level: 2}))
  renameSync(tmp,path(i))
  return {i, seen, weight, sha256:hash(bytes)}
}

async function run() {
  mkdirSync(folder, {recursive:true})
  const started = performance.now()
  const expected = counts(list)
  const jobs = list.map((_,i) => i).sort((a,b) => count(list[b])-count(list[a]))
  const results = []
  let done = 0, reused = 0
  const workers = Number(process.env.CENSUS_WORKERS || Math.min(3, Math.max(1,availableParallelism()-1)))
  assert.ok(Number.isInteger(workers) && workers >= 1 && workers <= list.length)
  console.log('Run',version,'|',list.length,'structures |',workers,'workers | depth',DEPTH)
  console.log(expected)
  const report = result => {
    results[result.i] = result
    done += result.seen
    if (result.seen > 100000 || done === expected.canonical)
      console.log(done.toLocaleString('en-US'), 'programs in', ((performance.now()-started)/1000).toFixed(1),'seconds')
  }
  if (!process.argv.includes('--fresh')) {
    for (const i of [...jobs]) {
      const file = new URL(i+'.json',folder)
      if (!existsSync(file) || !existsSync(path(i))) continue
      const info = JSON.parse(readFileSync(file))
      const bytes = gunzipSync(readFileSync(path(i)))
      if (info.i !== i || info.seen !== count(list[i]) || hash(bytes) !== info.sha256) continue
      jobs.splice(jobs.indexOf(i),1)
      report(info)
      reused++
    }
  }
  await Promise.all(Array.from({length:Math.min(jobs.length,workers)}, () => new Promise((resolve,reject) => {
    const worker = new Worker(new URL(import.meta.url), {workerData:version})
    const next = () => {
      if (jobs.length) worker.postMessage(jobs.shift())
      else worker.postMessage(null)
    }
    worker.on('message',result => {
      writeFileSync(new URL(result.i+'.json',folder),JSON.stringify(result))
      report(result)
      next()
    })
    worker.on('error',reject)
    worker.on('exit',code => code ? reject(new Error('Worker exited with code '+code)) : resolve())
    next()
  })))
  assert.equal(done,expected.canonical)
  assert.equal(results.reduce((a,b)=>a+b.weight,0),expected.framed)
  const manifest = {version, depth:DEPTH, stride:STRIDE, expected, results}
  writeFileSync(here('./runs/manifest.json'),JSON.stringify(manifest,null,2))
  console.log('Complete.',reused,'shards reused.')
}

if (isMainThread) await run()
else {
  assert.equal(version,workerData)
  parentPort.on('message', i => i === null ? parentPort.close() : parentPort.postMessage(processStructure(i)))
}
