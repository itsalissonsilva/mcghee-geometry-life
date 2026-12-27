// Run node plants.cjs after changing the plant geometry in dist/growth.js.
// Based on Niklas (1997), American Journal of Botany 84, pp. 16–25.
const fs = require('node:fs')
const path = require('node:path')
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads')
const { PI, cos, sin, min, max, sqrt, hypot, ceil, floor } = Math
const n = 31, samples = 19, scale = 384
const dist = path.join(__dirname, 'dist')
const Growth = new Function(fs.readFileSync(path.join(dist, 'growth.js'), 'utf8') + '\nreturn Growth')()

// The solar arc lies in the plane of the first fork. One projection axis
// stays parallel to z. Each bit records whether any stem covers a pixel.
const extent = 6 * scale, stride = 2 * extent / 32
const mask = new Uint32Array(2 * extent * stride)
function mark(row, left, right) {
  const i = ceil(left - .5), j = floor(right - .5)
  if (j < i) return
  const a = row * stride + (i >>> 5), b = row * stride + (j >>> 5)
  const start = 0xffffffff << (i & 31), end = 0xffffffff >>> (31 - (j & 31))
  if (a === b) mask[a] |= start & end
  else {
    mask[a] |= start
    for (let k = a + 1; k < b; ++k) mask[k] = 0xffffffff
    mask[b] |= end
  }
}

// The projected stem is the convex hull of the two end disks. Intersect
// each scanline with the disks and their two shared tangent segments.
function stem(x, z, r, u, v, s) {
  const dx = u - x, dz = v - z, dr = s - r, d2 = dx*dx + dz*dz
  const k = sqrt(max(0, d2 - dr*dr)), inv = 1/(d2 || 1)
  const ax = (-dx*dr - dz*k)*inv, az = (-dz*dr + dx*k)*inv
  const bx = (-dx*dr + dz*k)*inv, bz = (-dz*dr - dx*k)*inv
  const za = z+r*az, zb = z+r*bz, va = v+s*az, vb = v+s*bz
  const a0 = min(za,va), a1 = max(za,va), b0 = min(zb,vb), b1 = max(zb,vb)
  const slopeA = (dx + dr*ax)/(va-za || 1), slopeB = (dx + dr*bx)/(vb-zb || 1)
  const last = floor(max(z+r, v+s) - .5)
  for (let j = ceil(min(z-r, v-s) - .5); j <= last; ++j) {
    const y = j+.5
    let lo = Infinity, hi = -Infinity
    const e = r*r - (y-z)*(y-z), f = s*s - (y-v)*(y-v)
    if (e >= 0) { const h = sqrt(e); lo = x-h; hi = x+h }
    if (f >= 0) { const h = sqrt(f); lo = min(lo,u-h); hi = max(hi,u+h) }
    if (a0 <= y && y <= a1) {
      const h = x+r*ax + slopeA*(y-za)
      lo = min(lo,h); hi = max(hi,h)
    }
    if (b0 <= y && y <= b1) {
      const h = x+r*bx + slopeB*(y-zb)
      lo = min(lo,h); hi = max(hi,h)
    }
    mark(j,lo,hi)
  }
}

function measure(angle, twist) {
  const { parts, tips } = Growth.model('plant', { angle, twist, prob: 1 })
  const stems = []
  let surface = 0, sumH2 = 0, zMin = extent, zMax = extent, area = 0
  for (const [a,b,r,s,material,index] of parts) {
    if (material === 1 && index === 8) sumH2 += (max(0,b[1])/1.04)**2
    if (material !== 0) continue
    // Lateral area of a tapered segment. Exclude sporangia from both areas.
    surface += PI*(r+s)*hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2], s-r)
    for (const point of [a,b]) {
      if (hypot(...point)+max(r,s) >= extent/scale) throw Error('Projection exceeds grid')
    }
    const z = extent + a[2]*scale, v = extent + b[2]*scale
    zMin = min(zMin,z-r*scale,v-s*scale)
    zMax = max(zMax,z+r*scale,v+s*scale)
    stems.push([a[0]*scale,a[1]*scale,z,r*scale,b[0]*scale,b[1]*scale,v,s*scale])
  }
  const start = floor(zMin)*stride, end = ceil(zMax)*stride
  for (let j = 0; j < samples; j++) {
    const theta = PI*(j+.5)/samples, c = cos(theta), t = sin(theta)
    for (const p of stems) {
      stem(extent+t*p[0]-c*p[1],p[2],p[3],extent+t*p[4]-c*p[5],p[6],p[7])
    }
    for (let i = start; i < end; i++) {
      let v = mask[i]
      if (!v) continue
      mask[i] = 0
      v -= (v >>> 1) & 0x55555555
      v = ((v >>> 2) & 0x33333333) + (v & 0x33333333)
      area += ((((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24)
    }
  }
  return [area/(scale*scale*samples*surface), sumH2/tips]
}

if (!isMainThread) {
  const rows = []
  for (let v = workerData.offset; v < n; v += workerData.count) {
    for (let u = 0; u < n; u++) rows.push([v*n+u,...measure(5+2*u,3*v)])
  }
  parentPort.postMessage(rows)
} else {
  const count = min(4, require('node:os').availableParallelism())
  const data = { n, light: [], spores: [] }
  console.time('Generated plant samples')
  Promise.all(Array.from({length: count}, (_,offset) => new Promise((resolve,reject) => {
    const w = new Worker(__filename, { workerData: { offset, count } })
    w.once('error', reject)
    w.once('message', resolve)
  }))).then(results => {
    for (const [i,light,spores] of results.flat()) {
      data.light[i] = +light.toFixed(8)
      data.spores[i] = +spores.toFixed(8)
    }
    for (const key of ['light','spores']) {
      const values = data[key]
      if (values.length !== n*n || !values.every(Number.isFinite)) throw Error(key)
      for (const value of [min(...values),max(...values)]) {
        const i = values.indexOf(value)
        console.log(key, value, {angle: 5+2*(i%n), twist: 3*floor(i/n)})
      }
    }
    fs.writeFileSync(path.join(dist,'plants.js'), '// Generated by plants.cjs\nconst plantSamples='+JSON.stringify(data)+'\n')
    console.timeEnd('Generated plant samples')
  })
}
