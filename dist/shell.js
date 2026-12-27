/* Sweep a circular aperture along a logarithmic spiral. The software depth
   pass also runs on devices with GPU acceleration disabled. u runs toward
   the apex, v around the aperture. All growth parameters are dimensionless. */
const Shell = (() => {
  const { cos, sin, sqrt, pow, log, PI, min, max, abs, ceil, exp } = Math
  const tau = PI * 2
  const clamp = (a, b, c) => max(b, min(c, a))
  const start = .745
  const arc = v => 1.64 * cos(v) + 1.32 * cos(2*v) - .22 * cos(3*v)
  const dArc = v => -1.64 * sin(v) - 2.64 * sin(2*v) + .66 * sin(3*v)
  // Quantize periodic functions at finer intervals than a preview pixel.
  const steps = 4096, perRad = steps / tau, mask = steps - 1
  const table = fn => Float32Array.from({length:steps}, (_,i) => fn(i/perRad))
  const sine = table(sin), cosine = table(cos)
  const shift = table(arc), slope = table(dArc)
  const ripple = table(p => cos(p) + .18*cos(2*p))
  const tangent = table(p => sin(p) + .36*sin(2*p))
  const wireWeight = table(p => pow(max(0,cos(p)),18))
  const cube = n => n > 0 ? n*n*n : 0
  const baseView = {pitch:-.24, yaw:-.31, roll:.035, zoom:1}
  const spireView = {pitch:-1.32, yaw:-.18, roll:.31, zoom:1}
  function viewFor(t) {
    const s = min(t / 1.6, 1)
    const camera = {}
    for (const key in baseView) camera[key] = baseView[key] * (1-s) + spireView[key] * s
    return camera
  }
  function matrix({pitch:p, yaw:y, roll:r}) {
    return [
      cos(r)*cos(y)-sin(r)*sin(p)*sin(y), -sin(r)*cos(p), cos(r)*sin(y)+sin(r)*sin(p)*cos(y),
      sin(r)*cos(y)+cos(r)*sin(p)*sin(y), cos(r)*cos(p), sin(r)*sin(y)-cos(r)*sin(p)*cos(y),
      -cos(p)*sin(y), sin(p), cos(p)*cos(y)
    ]
  }

  function render(canvas, params, camera, mode = 'detail', wire = false) {
    const {w, d, t} = params
    const M = matrix(camera)
    const detail = mode === 'detail'
    const tiny = mode === 'thumb'
    const width = canvas.width, height = canvas.height
    const size = min(width, height)
    const context = canvas.getContext('2d')
    const image = context.createImageData(width, height)
    const pixel = image.data
    const zs = new Float32Array(width * height).fill(-1e5)
    const us = new Float32Array(width * height)
    const vs = new Float32Array(width * height)
    const b = log(w) / tau, c = (1 + d) / 2, a = 1 - c
    const offset = c * t
    const amplitude = params.rib ?? .048
    const count = params.ribs || 38

    // Refit the orthographic camera to the projected generating circles.
    let x0 = 1e4, x1 = -1e4, y0 = 1e4, y1 = -1e4
    for(let j = 0; j <= 160; j++) {
      const angle = tau * j / 80
      const R = exp(-b * angle), cs = cos(angle + start), sn = sin(angle + start)
      const dirX = M[0]*cs + M[1]*sn, dirY = M[3]*cs + M[4]*sn
      const cx = R * (c * dirX + M[2]*offset), cy = R * (c * dirY + M[5]*offset)
      const rx = R * a * sqrt(dirX**2 + M[2]**2), ry = R * a * sqrt(dirY**2 + M[5]**2)
      x0 = min(0, x0, cx - rx)
      x1 = max(0, x1, cx + rx)
      y0 = min(0, y0, cy - ry)
      y1 = max(0, y1, cy + ry)
    }
    const scale = min(width/(x1-x0), height/(y1-y0)) * camera.zoom * (tiny ? .91 : .94)
    const ox = (width - (x1+x0)*scale)/2, oy = (height - (y1+y0)*scale)/2

    // Barycentric depth and texture coordinates. Only visible samples are shaded.
    function triangle(A,B,C) {
      const dx = B.x - A.x, dy = B.y - A.y, ex = C.x - A.x, ey = C.y - A.y
      const det = dx * ey - dy * ex
      if(abs(det) < 1e-7) return
      const left = max(0, ceil(min(A.x, B.x, C.x))), right = min(width-1, max(A.x, B.x, C.x))
      const top = max(0, ceil(min(A.y,B.y,C.y))), end = min(height-1,max(A.y,B.y,C.y))
      const sx = ey/det, sy = -ex/det, tx = -dy/det, ty = dx/det
      const dz = B.z - A.z, ez = C.z - A.z
      for(let y=top; y<=end; y++) {
        let u = (left - A.x)*sx+(y-A.y)*sy, v = (left-A.x)*tx+(y-A.y)*ty
        for(let x=left, i=y*width+left; x<=right; x++,i++,u+=sx,v+=tx) {
          if (u < -1e-6 || v < -1e-6 || u+v > 1.000001) continue
          const z = A.z + dz*u + ez*v
          if (z <= zs[i]) continue
          zs[i] = z
          us[i] = A.u + (B.u-A.u)*u + (C.u-A.u)*v
          vs[i] = A.v + (B.v-A.v)*u + (C.v-A.v)*v
        }
      }
    }
    const sections = detail ? 100 : tiny ? 16 : 28
    const profile = []
    for (let i=0; i<=sections; i++) {
      const v = i*tau/sections
      profile.push({v, x:cos(v), z:sin(v), delta:-arc(v)/count})
    }
    let prev = profile.map(() => ({})), row = profile.map(() => ({}))
    const limit = min(11*tau, log(max(10, scale/2))/b)
    // Fine sampling at the lip and fewer vertices on the innermost turns.
    for (let u=0; u < limit;) {
      const R = exp(-b*u)
      const f = a * (1 + amplitude * (cos(u*count)+.18*cos(2*u*count)))
      for (let i=0; i<=sections; i++) {
        const P = row[i], V = profile[i]
        const angle = u + V.delta
        const radius = scale * exp(-b*angle)
        const xy = (c + f*V.x) * radius
        const x = cos(angle+start)*xy, y = sin(angle+start)*xy, z = (offset+f*V.z)*radius
        P.x = ox + x*M[0]+y*M[1]+z*M[2]
        P.y = oy + x*M[3]+y*M[4]+z*M[5]
        P.z = x*M[6]+y*M[7]+z*M[8]
        P.u = u
        P.v = V.v
        if(i && u) {
          triangle(prev[i-1], P, row[i-1])
          triangle(prev[i-1], prev[i], P)
        }
      }
      const tmp = row
      row = prev
      prev = tmp
      const density = detail ? 13 : tiny ? 2 : 4
      u += tau/(count * max(detail ? 1 : .5, density * (detail ? sqrt(R) : R)))
    }

    shade(pixel,zs,us,vs,M,b,c,a,w,offset,amplitude,count,width,size,detail,wire)
    context.putImageData(image,0,0)
  }
  function shade(pixel,zs,us,vs,M,b,c,a,w,offset,amplitude,count,width,size,detail,wire) {
    // A small screen-space horizon test darkens contact between whorls.
    const taps = new Int32Array(detail ? 30 : 6), weights = new Float64Array(taps.length)
    const inverseW = 1/w
    for(let r=0; r< (detail ? 3 : 1); r++) {
      const dist = max(2, size*(detail ? [.005,.022,.075][r] : .032))
      const n = detail ? 10 : 6
      for (let j=0; j<n; j++) {
        const angle = j*tau/n + r
        taps[r*n+j] = Math.round(cos(angle)*dist)+width*Math.round(sin(angle)*dist)
        weights[r*n+j] = 1/dist
      }
    }
    const spec = (x, n) => pow(max(0,x), n)
    let seed = 127737
    for (let i=0; i<zs.length; i++) {
      const z = zs[i]
      if(z === -1e5) continue
      const u = us[i], v = vs[i]
      const p = u*count, pv = (v*perRad)&mask, pp = (p*perRad)&mask
      const av = detail ? arc(v) : shift[pv]
      const angle = u - av/count + start
      const pa = (angle*perRad)&mask
      const co = detail ? cos(angle) : cosine[pa], si = detail ? sin(angle) : sine[pa]
      const cv = detail ? cos(v) : cosine[pv], sv = detail ? sin(v) : sine[pv]
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      const grain = seed/2147483648
      let stria = 0, radial = 0
      if (detail) {
        const line = p*9 + .65*sin(4*p+v) + .68*cos(v*9+p*.42)
        stria = sin(line) + .48*sin(2*line) + .8*sin(2.54*line + .5*sin(17*v))
        radial = sin(v*127 + .36*sin(p*1.21)) + sin(v*255 + .29*sin(p*2.86))
      }
      const wave = detail ? sin(p)+.36*sin(p*2) : tangent[pp]
      const f = 1 + amplitude*(detail ? cos(p) + .18*cos(2*p) : ripple[pp])
      const df = -amplitude * wave
      const X = c + a*f*cv, Z = offset + a*f*sv
      const dx = df * (detail ? dArc(v) : slope[pv])
      const nr = X * (f*cv + dx*sv)
      const nz = X * (f*sv - dx*cv)
      const nt = (b * (X*nr + Z*nz) / X - a*f*df*count) + .042*stria
      const length = sqrt(nr*nr + nt*nt + nz*nz)
      const horiz = (nr*co - nt*si)/length, vert = (nr*si + nt*co)/length
      const nx = M[0]*horiz + M[1]*vert + M[2]*nz/length
      const ny = M[3]*horiz + M[4]*vert + M[5]*nz/length
      const facing = clamp(M[6]*horiz + M[7]*vert + M[8]*nz/length, -1,1)
      const rim = detail ? (1-abs(facing))**3 : cube(1-abs(facing))
      const light = -.48*nx - .695*ny + .52*facing
      const glint = -.27*nx - .4*ny + .875*facing
      const back = .82*nx + .48*ny + .3*facing
      let occ = 0
      for(let j=0;j<taps.length;j++) {
        const oz = (zs[i+taps[j]]-z)*weights[j]
        if (oz > .25) occ += min(1, (oz-.25)*.8)
      }
      let gap = sqrt((X - c*inverseW)**2 + (Z-offset*inverseW)**2) - inverseW*a
      if(u >= tau) gap = min(gap,sqrt((X - c*w)**2 + (Z-offset*w)**2) - w*a)
      const contact = .37 + .63*clamp((gap + .015)/.19,0,1)
      const ao = max(.13,1-1.62*occ/taps.length) * contact
      const band = detail
        ? .935 + .10*cos(p+.4) + .045*sin(p*.31 + .6*cv) + .03*cos(v*14+p*.4)
        : .935 + .10*cosine[(pp+261)&mask]
      const highlight = detail ? spec(glint,23) : cube(cube(cube(glint)))
      let h = .09 + .87*max(0,light*.83+.17) + .23*highlight + .24*(detail ? spec(back,3) : cube(back)) + .36*rim
      h *= band * ao * max(.38, 1 - b * u*.19)
      if(facing < 0) h = (.085 + .46*max(0,-light) + .21*rim) * exp(-u*5.3) * ao
      if(detail || u < .04) h += .55 * exp(-u*220)
      h += (grain*.105 + .048*stria + .019*radial) * (.32+.86*h)
      if(wire) {
        const grid = detail ? max(spec(cos(p*2),18), spec(cos(v*48),18))
          : max(wireWeight[pp*2&mask], wireWeight[pv*48&mask])
        h = (.13+grid*1.12) * (.32+.87*h)
      }
      h = clamp(h,0,1.4)
      const ix = i*4
      const skyLight = .76*nx+.62*ny
      const sky = ((detail ? spec(skyLight,3) : cube(skyLight)) * .58 + rim * .47) * contact
      pixel[ix] = 10 + 398*h - 125*h*h
      pixel[ix+1] = 11 + 177*h + 59*h*h + sky * 45
      pixel[ix+2] = 13 + 66*h + 140*h*h + sky * 80
      pixel[ix+3] = 255
    }
  }
  return {render, viewFor}
})()
