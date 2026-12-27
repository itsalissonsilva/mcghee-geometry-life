const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync, statSync } = require('node:fs')
const { join } = require('node:path')
const vm = require('node:vm')

const dist = join(__dirname, '..', 'dist')
const scripts = ['forms', 'shell', 'growth', 'bio', 'plants', 'drag', 'performance']
const source = scripts.map(name => readFileSync(join(dist, name + '.js'), 'utf8')).join('\n')
const { Bio, Growth, PerformanceModel, shellDrag } = vm.runInNewContext(
  source + '\n;({ Bio, Growth, PerformanceModel, shellDrag })'
)
const { models, terrain, climb } = PerformanceModel

test('Every organism has a map and both sizes of each preset', () => {
  for (const [kind, group] of Object.entries(Bio.groups)) {
    const atlas = kind === 'shell' ? 'atlas' : kind + '-atlas'
    const ids = group.presets.flatMap(p => [p.id, p.id + '-small'])
    for (const id of [atlas, ...ids]) {
      assert.ok(statSync(join(dist, 'models', id + '.png')).size > 1000, id)
    }
  }
})

test('Light interception and spore dispersal favor different crowns at a fixed tip count', () => {
  const { traits, measure } = models.plant
  const narrow = measure(0, 0)
  const wide = measure(0.7, 75 / 90)
  assert.ok(narrow.spores > wide.spores)
  assert.ok(wide.light > narrow.light)
  for (const [u, v] of [[0, 0], [0.7, 75 / 90], [1, 1]]) {
    const plant = Growth.model('plant', traits(u, v))
    const tips = plant.parts.filter(part => part[4] === 1 && part[5] === 8)
    assert.equal(tips.length, 128)
    const sum = tips.reduce((s, [, tip]) => s + (Math.max(0, tip[1]) / 1.04) ** 2, 0)
    assert.ok(Math.abs(measure(u, v).spores - sum / tips.length) < 1e-7)
  }
})

test('Wide gaps reduce capture and crowded sheets restrict water flow', () => {
  const { measure } = models.bryo
  const crowded = measure(0, 1 / 3)
  const open = measure(1, 1)
  const reference = measure(0.625, 0.12 / 0.45)
  assert.ok(crowded.area > 7)
  assert.equal(open.area, 0.5)
  assert.ok(reference.a > open.a && reference.b > crowded.b)
  assert.ok(measure(0.6, 0.4, 12).density > measure(0.6, 0.4, 42).density)
})

test('The drag interpolator reproduces measured values and stays inside the sampled region', () => {
  for (const [d, w, cd] of [[0.1, 1.5, 0.37], [0.31, 3, 0.56], [0.43, 2, 0.44], [0.5, 3.5, 1.15]]) {
    assert.ok(Math.abs(shellDrag(d, w)[1] - cd) < 1e-9)
  }
  assert.equal(shellDrag(0.8, 4), null)
})

for (const [kind, model] of Object.entries(models)) {
  test(kind + ' walks stay on the surface and only accept improvements', () => {
    const starts = [...model.start, [0, 0], [1, 1], [1, 0], [0, 1]]
    for (const weight of new Set([0, 0.25, model.weight / 100, 0.5, 1])) {
      const field = terrain(kind, weight, 20)
      for (const [u, v] of starts) {
        const path = climb(u, v, field)
        assert.ok(path.length > 0)
        for (const [i, point] of path.entries()) {
          const { u, v, z } = point
          assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1)
          assert.ok(z > 0 && z <= 1 + 1e-10)
          if (i) assert.ok(z > path[i - 1].z)
          const { a, b } = model.measure(u, v, 20)
          // The displayed field interpolates the sampled grid between vertices.
          assert.ok(Math.abs(z - a ** (1 - weight) * b ** weight) < 0.004)
        }
      }
    }
  })
}
