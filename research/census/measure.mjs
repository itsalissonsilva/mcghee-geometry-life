import {ROT, MUL} from './grammar.mjs'

export const DEPTH = 8
export const STRIDE = 2 * DEPTH + 3
const side = 2 * DEPTH + 1
const volume = side ** 3
const origin = (volume - 1) / 2
const step = [1, side, side * side, -1, -side, -side * side]
const dim = [0, 1, 1, 2, 1, 2, 2, 3]

// Each point and undirected edge has an exact integer address. Revisited
// points may have a new orientation or state, so still expand every edge.
export function instrument({n, arity, targets}) {
  const offset = [0]
  for (let i = 0; i < n; i++) offset.push(offset[i] + arity[i])
  const space = new Uint32Array(volume), lines = new Uint32Array(3 * volume)
  const pos = new Uint16Array(1 << (DEPTH + 1))
  const state = new Uint8Array(pos.length), frame = new Uint8Array(pos.length)
  pos[0] = origin
  let stamp = 0
  return function evaluate(dirs, rots, orbit, bytes, start) {
    stamp++
    space[origin] = stamp
    let sites = 1, segments = 0, axes = 0, head = 0, end = 1
    for (let depth = 1; depth <= DEPTH; depth++) {
      const stop = end
      for (; head < stop; head++) {
        const u = state[head], p = pos[head], orientation = frame[head]
        const basis = ROT[orientation], row = MUL[orientation]
        for (let i = offset[u]; i < offset[u + 1]; i++) {
          const direction = basis[dirs[i]]
          const j = p + step[direction], axis = direction % 3
          const line = 3 * (direction < 3 ? p : j) + axis
          axes |= 1 << axis
          if (space[j] !== stamp) {
            space[j] = stamp
            sites++
          }
          if (lines[line] !== stamp) {
            lines[line] = stamp
            segments++
          }
          state[end] = targets[i]
          frame[end] = row[rots[i]]
          pos[end++] = j
        }
      }
      bytes[start++] = sites & 255
      bytes[start++] = (sites >> 8) | (dim[axes] << 1)
    }
    bytes[start++] = segments & 255
    bytes[start++] = segments >> 8
    bytes[start] = orbit
  }
}

export function record(bytes, i, depth = DEPTH) {
  const cursor = i * STRIDE + 2 * (depth - 1)
  const end = (i + 1) * STRIDE
  return {
    sites: bytes[cursor] + 256 * (bytes[cursor + 1] & 1),
    dimension: bytes[cursor + 1] >> 1,
    finalSegments: bytes[end - 3] + 256 * bytes[end - 2],
    orbit: bytes[end - 1]
  }
}
