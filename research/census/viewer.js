// One lattice site or undirected bond per location, dated by its first visit.
// Replay masks later geometry while keeping the fit of the complete specimen.
window.specimenView = function specimenView(canvas) {
  const ctx = canvas.getContext('2d')
  const { sin, cos, min, max, sqrt, abs, floor, ceil } = Math
  const clamp = (x, lo, hi) => min(hi, max(lo, x))
  const listeners = new AbortController()
  const listen = (type, handler, options = {}) =>
    canvas.addEventListener(type, handler, { ...options, signal: listeners.signal })
  let sites, bonds, generation, yaw, pitch, zoom, drag, image, zBuffer, frame = 0

  function set(edges, depth = Infinity, preserveView = false) {
    const points = new Map(), links = new Map()
    function site(x, y, z, t) {
      const key = [x, y, z].join(',')
      if (!points.has(key)) points.set(key, { id: points.size, x, y, z, t })
      const p = points.get(key)
      p.t = min(t, p.t)
      return p
    }
    site(0, 0, 0, 0)
    for (const [x, y, z, u, v, w, t] of edges) {
      const a = site(x, y, z, t), b = site(u, v, w, t)
      const key = min(a.id, b.id) + ':' + max(a.id, b.id)
      if (!links.has(key) || t < links.get(key).t) links.set(key, { a, b, t })
    }
    sites = [...points.values()]
    bonds = [...links.values()]
    generation = depth
    if (preserveView) schedule()
    else reset()
  }

  function reset() {
    yaw = 0.66
    pitch = 0.48
    zoom = 1
    schedule()
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw)
  }

  function draw() {
    frame = 0
    const width = canvas.clientWidth, height = canvas.clientHeight
    if (!width || !height) return
    const ratio = min(clamp(window.devicePixelRatio * 1.5, 2, 3), 1800 / max(width, height))
    const w = Math.round(width * ratio), h = Math.round(height * ratio)
    if (!image || w !== image.width || h !== image.height) {
      canvas.width = w
      canvas.height = h
      image = ctx.createImageData(w, h)
      zBuffer = new Float32Array(w * h)
    }
    image.data.fill(0)
    zBuffer.fill(-Infinity)
    const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch)
    let x0 = 0, x1 = 0, y0 = 0, y1 = 0, z0 = 0, z1 = 0
    for (const p of sites) {
      const z = cy * p.z - sy * p.x
      p.u = cy * p.x + sy * p.z
      p.v = sp * z - cp * p.y
      p.d = cp * z + sp * p.y
      x0 = min(x0, p.u)
      x1 = max(x1, p.u)
      y0 = min(y0, p.v)
      y1 = max(y1, p.v)
      z0 = min(z0, p.d)
      z1 = max(z1, p.d)
    }
    const unit = 0.84 * zoom * min(w / max(1, x1 - x0), h / max(1, y1 - y0))
    const span = max(1, z1 - z0) * unit
    const radius = clamp(unit * 0.112, ratio * 1.55, ratio * 9) * sqrt(zoom)
    for (const p of sites) {
      p.u = w / 2 + (p.u - (x0 + x1) / 2) * unit
      p.v = h / 2 + (p.v - (y0 + y1) / 2) * unit
      p.d = (p.d - (z0 + z1) / 2) * unit
    }

    // Orthographic ray intersections with capsules. A capsule of length zero
    // gives a site sphere. The depth buffer resolves crossing bonds exactly.
    const pixels = image.data, light = canvas.dataset.ink === 'light'
    function capsule(a, b, r) {
      const dx = b.u - a.u, dy = b.v - a.v, dz = b.d - a.d
      const length = Math.hypot(dx, dy)
      const tilt = length ? dz / Math.hypot(length, dz) : 0
      const loX = max(0, ceil(min(a.u, b.u) - r)), hiX = min(w - 1, floor(max(a.u, b.u) + r))
      const loY = max(0, ceil(min(a.v, b.v) - r)), hiY = min(h - 1, floor(max(a.v, b.v) + r))
      for (let y = loY; y <= hiY; y++) {
        for (let x = loX; x <= hiX; x++) {
          let u = x - a.u, v = y - a.v, t = 0
          if (length > 1e-8) {
            const across = (dx * v - dy * u) / length
            if (abs(across) > r) continue
            const along = (dx * u + dy * v) / length
            t = clamp((along + tilt * sqrt(r * r - across * across)) / length, 0, 1)
          } else if (dz > 0) t = 1
          u -= t * dx
          v -= t * dy
          const face = r * r - u * u - v * v
          if (face < 0) continue
          const root = sqrt(face), z = a.d + dz * t + root, i = y * w + x
          if (z <= zBuffer[i]) continue
          zBuffer[i] = z
          const nx = u / r, ny = v / r, nz = root / r
          const diffuse = max(0, -0.49 * nx - 0.72 * ny + 0.49 * nz)
          const glint = max(0, -0.3 * nx - 0.4 * ny + 0.866 * nz) ** 20
          const near = clamp(z / span + 0.5, 0, 1)
          const base = a === b ? 12 + 91 * diffuse : 34 + 138 * diffuse
          let shade = base + 142 * glint + 66 * (1 - nz) ** 3
          if (light) shade = min(255, 84 + shade * 1.06) * (0.52 + 0.48 * near)
          else shade += (240 - shade) * (1 - near) ** 2 * 0.59
          // A small contrasting inset identifies the seed.
          if (a === b && !a.id && nz > 0.89) shade = light ? 0 : 255
          pixels[4 * i] = pixels[4 * i + 1] = pixels[4 * i + 2] = shade
          pixels[4 * i + 3] = 255
        }
      }
    }
    for (const { a, b, t } of bonds) if (t <= generation) capsule(a, b, radius * 0.41)
    for (const p of sites) if (p.t <= generation) capsule(p, p, radius * (p.id ? 1 : 1.42))
    ctx.putImageData(image, 0, 0)
  }

  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0
  canvas.style.touchAction = 'none'
  canvas.style.cursor = 'grab'
  listen('pointerdown', e => {
    if (e.button !== 0 || drag) return
    canvas.focus({ preventScroll: true })
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch }
    canvas.style.cursor = 'grabbing'
  })
  listen('pointermove', e => {
    if (e.pointerId !== drag?.id) return
    const speed = Math.PI / max(160, min(canvas.clientWidth, canvas.clientHeight))
    yaw = drag.yaw + speed * (e.clientX - drag.x)
    pitch = drag.pitch + speed * (e.clientY - drag.y)
    schedule()
  })
  function release(e) {
    if (e.pointerId !== drag?.id) return
    drag = null
    canvas.style.cursor = 'grab'
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(event, release)
  listen('wheel', e => {
    if (document.activeElement !== canvas || e.ctrlKey) return
    e.preventDefault()
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1)
    zoom = clamp(zoom * Math.exp(-delta * 0.0015), 0.5, 3)
    schedule()
  }, { passive: false })
  listen('keydown', e => {
    if (e.metaKey || e.altKey || e.ctrlKey) return
    switch (e.key) {
      case 'ArrowLeft': yaw -= 0.13; break
      case 'ArrowRight': yaw += 0.13; break
      case 'ArrowUp': pitch -= 0.13; break
      case 'ArrowDown': pitch += 0.13; break
      case '+': case '=': zoom = min(3, zoom * 1.2); break
      case '-': zoom = max(0.5, zoom / 1.2); break
      case 'Home': case '0': reset(); break
      default: return
    }
    e.preventDefault()
    schedule()
  })
  const observer = new ResizeObserver(schedule)
  observer.observe(canvas)
  set([])
  return {
    set, reset,
    depth(t) { generation = t; schedule() },
    destroy() {
      observer.disconnect()
      listeners.abort()
      cancelAnimationFrame(frame)
      canvas.style.cursor = canvas.style.touchAction = ''
    }
  }
}
