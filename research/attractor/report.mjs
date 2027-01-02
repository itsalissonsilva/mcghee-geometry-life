import assert from 'node:assert/strict'
import {existsSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {hash} from '../paired/files.mjs'
import {plan,archive,probes} from './protocol.mjs'
import {read,paths,summarize,round} from './summary.mjs'

// The plotted population is fixed at step zero. Each panel keeps the
// same denominator even if a path crosses the threshold several times.
function figure(byShock){
  const series=byShock.map(({shock,crab})=>{
    const visits=[0],passing=[0,...crab.passingAfterLoss]
    for(const n of crab.firstReturns)visits.push(visits.at(-1)+n)
    assert.equal(visits.at(-1),crab.returned)
    assert.equal(passing.at(-1),crab.atEnd)
    assert.ok(visits.every((n,i)=>n>=passing[i]))
    return {shock,n:crab.lost,visits,passing}
  })
  const top=Math.max(10,10*Math.ceil(10*Math.max(...series.map(s=>s.visits.at(-1)/s.n))))
  const bold='#171717',gray='#606060'
  const line=(x,y,w,stroke,dash='')=>'<path d="M'+x+' '+y+'h'+w+'" stroke="'+stroke+'" stroke-width="2" '+dash+'/>'
  const text=(x,y,s,style='')=>'<text x="'+x+'" y="'+y+'" '+style+'>'+s+'</text>'
  const dashed='stroke-dasharray="6 4"'
  const svg=[
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 624" role="img" aria-labelledby="title desc">',
    '<title id="title">Crab-screen recovery after the initial loss</title>',
    '<desc id="desc">Four disturbance sizes for run 144076. The solid curve counts paths that have returned at least once. The dashed curve counts paths passing at the indicated step.</desc>',
    '<rect width="880" height="624" fill="white"/>',
    '<g font-family="Arial, sans-serif" font-size="14" fill="'+bold+'">',
    text(34,36,'Recovery after losing the crab-like form','font-size="23" font-weight="bold"'),
    line(35,63,34,bold),text(78,68,'Passed again at least once'),
    line(320,63,34,gray,dashed),text(363,68,'Passing at this step'),
    text(840,68,'Run 144076','text-anchor="end" fill="'+gray+'"')
  ]
  for(const [i,s] of series.entries()){
    const left=71+425*(i%2),bottom=291+250*Math.floor(i/2)
    const x=j=>left+331*j/plan.steps
    const y=n=>bottom-147*n/top
    svg.push(text(left-35,bottom-179,(s.shock/10)+'% perturbation','font-weight="bold" font-size="17"'),
      text(left+331,bottom-179,s.n.toLocaleString('en-US')+' initial losses','text-anchor="end" fill="'+gray+'"'))
    for(const v of [0,top/2,top]){
      svg.push('<path d="M'+left+' '+y(v)+'h331" stroke="#d4d4d4"/>',
        text(left-10,y(v)+5,v+'%','text-anchor="end" fill="'+gray+'"'))
    }
    for(const j of [0,8,16,24,32])svg.push(text(x(j),bottom+21,j,'text-anchor="middle" fill="'+gray+'"'))
    for(const values of [s.visits,s.passing]){
      const ever=values===s.visits,stroke=ever?bold:gray
      const points=values.map((n,j)=>x(j).toFixed(2)+','+y(n*100/s.n).toFixed(2))
      svg.push('<polyline points="'+points.join(' ')+'" stroke-width="2.5" fill="none" stroke="'+stroke+'" '+(ever?'':dashed)+'/>')
    }
  }
  svg.push(text(440,602,'Random steps since the disturbance','text-anchor="middle" font-size="16"'),'</g>','</svg>')
  return svg.join('\n')+'\n'
}

const data=archive(),batches=paths(data)
assert.equal(probes(data),read('probes.csv').toString())
const {result,detail,returns}=summarize(data,batches)
const check=process.argv.includes('--check')
function save(name,body){
  const f=new URL(name,import.meta.url)
  if(check||existsSync(f))assert.ok(read(name).equals(Buffer.from(body)),name+' differs')
  else writeFileSync(f,body)
}
const chart=figure(result.byShock)
result.sha256={
  'paths.csv':hash(gunzipSync(read('paths.csv.gz'))),'probes.csv':hash(read('probes.csv')),
  'by-start.csv':hash(detail),'recovery.svg':hash(chart),'returns.csv':hash(returns)
}
save('returns.csv',returns)
save('by-start.csv',detail)
save('recovery.svg',chart)
save('results.json',JSON.stringify(result,(_,v)=>round(v),2)+'\n')
console.log('Verified inputs, interventions and',result.trajectories,'paths with',result.measurements,'measurements')
console.log('Recovery after leaving both criteria',result.jointRecovery)
console.table(result.byShock.map(({shock,crab,shell,controlMedians})=>({
  shock,pass:crab.initialPass,lost:crab.lost,returned:crab.returned,end:crab.atEnd,last8:crab.lastEight,
  shell:shell.n,delta:round(shell.delta32),medianControl:round(controlMedians.medianDelta32)
})))
