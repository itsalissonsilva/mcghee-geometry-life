// J. A. Chamberlain Jr. (1976), Palaeontology 19, p. 543, table 1.
// https://palass.org/sites/default/files/media/publications/palaeontology/volume_19/vol19_part3_pp539-563.pdf#page=5
// Models 1 through 34 with circular apertures (S = 1), in specimen order.
// Each row gives D, W, Cd at 30 degrees, and Cd at the calculated resting
// orientation. D, W and both drag coefficients are dimensionless.
const shellDrag = (() => {
  const rows = [
    [0.10, 1.5, 0.39, 0.37], [0.10, 2.0, 0.52, 0.48],
    [0.10, 2.5, 0.57, 0.48], [0.10, 3.0, 0.66, 0.58],
    [0.10, 3.5, 0.63, 0.75], [0.10, 4.0, 0.64, 0.77],
    [0.10, 4.5, 0.67, 0.85], [0.10, 5.0, 0.69, 0.95],
    [0.20, 1.5, 0.54, 0.51], [0.20, 2.0, 0.57, 0.49],
    [0.20, 2.5, 0.52, 0.46], [0.20, 3.0, 0.73, 0.65],
    [0.20, 3.5, 0.70, 0.66], [0.20, 4.0, 0.63, 0.64],
    [0.20, 4.5, 0.75, 0.82], [0.20, 5.0, 0.72, 0.80],
    [0.30, 1.5, 0.46, 0.48], [0.30, 2.0, 0.51, 0.48],
    [0.30, 2.5, 0.58, 0.51], [0.31, 3.0, 0.59, 0.56],
    [0.30, 3.5, 0.71, 0.67], [0.30, 4.0, 0.66, 0.72],
    [0.30, 4.5, 0.70, 0.78], [0.30, 5.0, 0.73, 0.85],
    [0.40, 1.5, 0.51, 0.49], [0.43, 2.0, 0.44, 0.44],
    [0.40, 2.5, 0.56, 0.49], [0.40, 3.0, 0.67, 0.63],
    [0.40, 4.0, 0.92, 0.81], [0.50, 1.5, 0.49, 0.51],
    [0.50, 2.0, 0.50, 0.45], [0.50, 2.5, 0.67, 0.58],
    [0.50, 3.5, 1.10, 1.15], [0.60, 1.5, 0.55, 0.49]
  ]
  // Zero-based Delaunay triangles, computed once with 0.1 D and 0.5 W
  // scaled to equal lengths, the nominal grid spacing of the experiments.
  const triangles = [
    [0,1,9], [0,8,9], [1,2,9], [2,3,11], [2,9,10], [2,10,11],
    [3,4,11], [4,5,13], [4,11,12], [4,12,13], [5,6,14], [5,13,14],
    [6,7,15], [6,14,15], [8,9,16], [9,10,18], [9,16,17], [9,17,18],
    [10,11,18], [11,12,20], [11,18,19], [11,19,20], [12,13,20], [13,14,21],
    [13,20,21], [14,15,22], [14,21,22], [15,22,23], [16,17,24], [17,18,26],
    [17,24,25], [17,25,26], [18,19,26], [19,20,27], [19,26,27], [20,21,28],
    [20,27,28], [21,22,28], [22,23,28], [23,28,32], [24,25,29], [25,26,31],
    [25,29,30], [25,30,31], [26,27,31], [27,28,32], [27,31,32], [29,30,33],
    [30,31,33], [31,32,33]
  ].map(([i,j,k]) => {
    const a = rows[i], b = rows[j], c = rows[k]
    const bx = b[0] - a[0], by = b[1] - a[1]
    const cx = c[0] - a[0], cy = c[1] - a[1]
    return {a, b, c, bx, by, cx, cy, inv: 1 / (bx * cy - by * cx)}
  })

  // Interpolate with barycentric weights, allowing roundoff at shared edges.
  return (d, w) => {
    if (!Number.isFinite(d) || !Number.isFinite(w)) return null
    for (const {a, b, c, bx, by, cx, cy, inv} of triangles) {
      const x = d - a[0], y = w - a[1]
      const v = (x * cy - y * cx) * inv
      const u = (y * bx - x * by) * inv
      const t = 1 - u - v
      if (Math.min(t, v, u) < -1e-12) continue
      return [
        t * a[2] + v * b[2] + u * c[2],
        t * a[3] + v * b[3] + u * c[3]
      ]
    }
    return null // Outside the convex hull of the measurements.
  }
})()
