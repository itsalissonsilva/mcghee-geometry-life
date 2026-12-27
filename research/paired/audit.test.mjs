import assert from 'node:assert/strict'
import {audit,criteria,thresholds,cutoff} from './audit.mjs'
import {turn,times,dot,cross,apply} from '../recovery/motion.mjs'

// Dimensionless fixtures for individual geometric tests. No fixture enters
// the audit module or the blind search.
const sample=(rows,links=[])=>({nodes:rows.map(([x,y,r,parent])=>({p:[x,y,0],r,parent})),links})
const upright=sample([
  [0,.43,.08,-1],[0,.68,.11,0],[0,.81,.04,1],[0,.92,.08,2],
  [-.36,.47,.042,1],[.36,.47,.042,1],[-.10,.04,.04,0],[.10,.04,.04,0]
])
const broad=sample([
  [0,-.22,.27,-1],[0,-.11,.32,0],[0,0,.34,1],[0,.11,.32,2],[0,.22,.27,3],
  [-.78,-.50,.04,0],[.78,-.50,.04,0],[-.95,-.25,.04,1],[.95,-.25,.04,1],
  [-1,0,.04,2],[1,0,.04,2],[-.94,.19,.04,3],[.94,.19,.04,3],
  [-.81,.50,.135,4],[.81,.50,.135,4]
])
const forked=structuredClone(broad)
forked.nodes[13].r=forked.nodes[14].r=.04
for(const side of [-1,1])for(const x of [.72,.90]){
  forked.nodes.push({p:[side*x,.63,0],r:.03,parent:side<0?13:14})
}
const fan=structuredClone(broad)
for(const site of fan.nodes.slice(5))site.parent=2
const line=sample([[0,0,.1,-1],[0,.5,.1,0],[0,1,.1,1]])
const wire=structuredClone(broad)
for(const site of wire.nodes.slice(0,5))site.r=.006
const fused=structuredClone(upright)
fused.links=[[6,7]]
const headless=structuredClone(upright)
headless.nodes[3].r=.039
const plain=structuredClone(broad)
plain.nodes[13].r=plain.nodes[14].r=.04
const Q=times(turn([0,1,0],.45),turn([1,0,0],-.69))
const transform=({nodes,links})=>({nodes:nodes.map(n=>({
  ...n,p:apply(Q,n.p).map((x,i)=>x*19.8+[9,-8,15][i]),r:n.r*19.8
})),links})
for(const [trace,expected] of [[upright,'human'],[broad,'crab'],[forked,'crab'],[line],[fan],[wire],[fused],[headless],[plain]]){
  const a=audit(trace),b=audit(transform(trace))
  for(const name of ['human','crab']){
    const {parts,basis,pass,score}=a[name]
    assert.equal(parts.length,criteria[name].length)
    assert.equal(parts.length,thresholds[name].length)
    assert.ok(parts.every(x=>Number.isFinite(x)&&x>=0&&x<=1+1e-12))
    assert.equal(pass,score>=cutoff&&parts.every((x,i)=>x>=thresholds[name][i]))
    assert.equal(pass,name===expected,JSON.stringify({name,expected,parts,score}))
    assert.ok(Math.abs(b[name].score-score)<1e-8,JSON.stringify({name,expected,parts,other:b[name].parts}))
    assert.ok(Math.abs(dot(cross(basis[0],basis[1]),basis[2])-1)<1e-12)
  }
}
// A full penalty on every mirror sample can round a few ulps above one.
// Exercise that boundary as well as graphs with coincident or repeated joins.
let seed=131
const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
for(let i=0;i<500;i++){
  const nodes=Array.from({length:1+Math.floor(rnd()*80)},(_,j)=>({
    p:[rnd(),rnd(),rnd()],parent:j?Math.floor(rnd()*j):-1,r:.01+rnd()*.2
  }))
  const index=()=>Math.floor(rnd()*nodes.length)
  const links=Array.from({length:Math.floor(rnd()*20)},()=>[index(),index()]).filter(([i,j])=>i!==j)
  for(const {parts,score} of Object.values(audit({nodes,links}))){
    assert.ok([...parts,score].every(x=>Number.isFinite(x)&&x>=0&&x<=1))
  }
}
console.log('Post hoc screens passed positive, negative, transformed, joined and random fixtures')
