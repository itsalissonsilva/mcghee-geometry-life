//! Build the exact equivalence relation on the generation-eight rooted
//! segment sets. Compile with rustc -O --edition=2021 geometry.rs.
use std::{
    collections::hash_map::DefaultHasher,
    fs,
    hash::{Hash, Hasher},
    io::{BufWriter, Write},
    sync::atomic::{AtomicU32, AtomicUsize, Ordering::Relaxed},
    thread,
    time::Instant,
};

const N: usize = 11_456_806;
const V: usize = 17 * 17 * 17;
const L: usize = V * 3;
const ROOT: usize = V / 2;
const STEP: [i32; 6] = [1, 17, 289, -1, -17, -289];
const MASK: u64 = (1 << 24) - 1;
type Shape = [u64; 33]; // 2,064 possible undirected edges, one bit each
type P = [i32; 3];

fn point(i: usize) -> P {
    [
        (i % 17) as i32 - 8,
        (i / 17 % 17) as i32 - 8,
        (i / 289) as i32 - 8,
    ]
}
fn addr([x, y, z]: P) -> usize {
    (ROOT as i32 + x + 17 * y + 289 * z) as usize
}
fn l1([x, y, z]: P) -> i32 {
    x.abs() + y.abs() + z.abs()
}
fn rotate(r: &[u8], p: P) -> P {
    let [x, y, z] = p;
    let a = [x, y, z, -x, -y, -z];
    [a[r[0] as usize], a[r[1] as usize], a[r[2] as usize]]
}

struct Table<'a> {
    rot: &'a [u8],
    mul: &'a [u8],
    rules: &'a [u8],
    programs: &'a [u8],
    turns: Vec<Vec<u16>>,
    weights: Vec<P>,
}

impl<'a> Table<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        let (rot, rest) = bytes.split_at(144);
        let (mul, rest) = rest.split_at(576);
        let (rules, programs) = rest.split_at(188 * 8);
        assert_eq!(programs.len(), 9 * N);
        let mut turns = vec![vec![u16::MAX; L]; 24];
        let mut weights = vec![[0; 3]; L];
        let mut edges = Vec::new();
        let mut compact = vec![u16::MAX; L];
        for i in 0..V {
            let p = point(i);
            for axis in 0..3 {
                let mut q = p;
                q[axis] += 1;
                if l1(p) > 8 || l1(q) > 8 {
                    continue;
                }
                let k = i * 3 + axis;
                compact[k] = edges.len() as u16;
                edges.push((k, p, q));
                // Equivariant vector to narrow the possible orientations.
                // The same radial weight applies to all rotated midpoints.
                let v = [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
                let r = v.iter().map(|t| t * t).sum::<i32>();
                let w = 1 + (r * r * 31 + r * 17) % 65521;
                weights[k] = v.map(|x| x * w);
            }
        }
        assert_eq!(edges.len(), 2064);
        for g in 0..24 {
            let r = &rot[6 * g..6 * g + 3];
            let mut seen = vec![false; edges.len()];
            for &(k, p, q) in &edges {
                let u = addr(rotate(r, p));
                let v = addr(rotate(r, q));
                let a = match u.abs_diff(v) {
                    1 => 0,
                    17 => 1,
                    289 => 2,
                    _ => unreachable!(),
                };
                let idx = compact[3 * u.min(v) + a];
                assert!(!seen[idx as usize]);
                seen[idx as usize] = true;
                turns[g][k] = idx;
            }
        }
        Table {
            rot,
            mul,
            rules,
            programs,
            turns,
            weights,
        }
    }
}

#[derive(Clone, Copy, Default)]
struct Node {
    pos: u16,
    state: u8,
    rot: u8,
}
struct Scratch {
    seen: Vec<u32>,
    lines: Vec<u32>,
    edges: Vec<usize>,
    queue: [Node; 511],
    stamp: u32,
}
impl Scratch {
    fn new() -> Self {
        let mut queue = [Node::default(); 511];
        queue[0].pos = ROOT as u16;
        Self {
            seen: vec![0; V],
            lines: vec![0; L],
            edges: Vec::with_capacity(510),
            queue,
            stamp: 0,
        }
    }
    fn geometry(&mut self, t: &Table, id: u32) -> (Shape, usize) {
        let i = (id as usize - 1) * 9;
        let b = &t.programs[i..i + 9];
        let s = b[0] as usize * 8;
        let rule = &t.rules[s..s + 8];
        let mut offset = [0; 5];
        for j in 0..4 {
            offset[j + 1] = offset[j] + rule[j] as usize
        }
        self.stamp += 1;
        let stamp = self.stamp;
        self.seen[ROOT] = stamp;
        self.edges.clear();
        let (mut head, mut tail, mut sites, mut axes) = (0, 1, 1u16, 0u32);
        let mut moment = [0; 3];
        for _ in 0..8 {
            let end = tail;
            while head < end {
                let node = self.queue[head];
                head += 1;
                let u = node.state as usize;
                let frame = node.rot as usize;
                for j in offset[u]..offset[u + 1] {
                    let a = b[j + 1] as usize;
                    let d = t.rot[frame * 6 + a / 24] as usize;
                    let p = node.pos as usize;
                    let q = (p as i32 + STEP[d]) as usize;
                    if self.seen[q] != stamp {
                        self.seen[q] = stamp;
                        sites += 1;
                    }
                    let axis = d % 3;
                    axes |= 1 << axis;
                    let line = 3 * p.min(q) + axis;
                    if self.lines[line] != stamp {
                        self.lines[line] = stamp;
                        self.edges.push(line);
                        let v = t.weights[line];
                        for k in 0..3 {
                            moment[k] += v[k]
                        }
                    }
                    self.queue[tail] = Node {
                        pos: q as u16,
                        state: rule[4 + j],
                        rot: t.mul[frame * 24 + a % 24],
                    };
                    tail += 1;
                }
            }
        }
        assert_eq!(
            sites | ((axes.count_ones() as u16) << 9),
            u16::from_le_bytes([b[5], b[6]])
        );
        assert_eq!(self.edges.len(), u16::from_le_bytes([b[7], b[8]]) as usize);

        // Minimize the pair (rotated moment, full bitset) over the cube
        // group. Ties in the first component must all be evaluated.
        let best = t
            .rot
            .chunks_exact(6)
            .map(|r| rotate(r, moment))
            .min()
            .unwrap();
        let mut key = [u64::MAX; 33];
        let mut pose = 0;
        for (g, r) in t.rot.chunks_exact(6).enumerate() {
            if rotate(r, moment) != best {
                continue;
            }
            let mut bits = [0u64; 33];
            let turn = &t.turns[g];
            for &edge in &self.edges {
                let ix = turn[edge] as usize;
                bits[ix / 64] |= 1u64 << (ix % 64);
            }
            if bits < key {
                key = bits;
                pose = g
            }
        }
        (key, pose)
    }
}

// The 40-bit tag is only a sort key. Every equal-tag group is split by
// exact equality of all 2,064 bits. The low 24 bits hold the one-based ID.
fn tag(shape: &Shape) -> u64 {
    let mut h = DefaultHasher::new();
    shape.hash(&mut h);
    h.finish() & !MASK
}

fn main() {
    let started = Instant::now();
    let threads: usize = std::env::var("CENSUS_WORKERS")
        .unwrap_or("4".into())
        .parse()
        .unwrap();
    assert!((1..=32).contains(&threads));
    let bytes = fs::read("runs/geometry-input.bin").unwrap();
    let t = &Table::new(&bytes);
    let mut index = vec![0u64; N];
    let members: Vec<_> = (0..N).map(|_| AtomicU32::new(0)).collect();
    println!("Reconstructing {N} programs with {threads} threads");
    let done = AtomicUsize::new(0);
    let progress = &done;
    thread::scope(|scope| {
        // Interleave small blocks across workers to spread large structures.
        let mut batches: Vec<Vec<_>> = (0..threads).map(|_| Vec::new()).collect();
        for (i, block) in index.chunks_mut(32768).enumerate() {
            batches[i % threads].push((i * 32768, block))
        }
        for batch in batches {
            let output = &members;
            scope.spawn(move || {
                let mut worker = Scratch::new();
                for (start, block) in batch {
                    for (j, k) in block.iter_mut().enumerate() {
                        let id = (start + j + 1) as u32;
                        let (shape, pose) = worker.geometry(t, id);
                        *k = tag(&shape) | id as u64;
                        output[start + j].store(id | ((pose as u32) << 24), Relaxed);
                    }
                    let old = progress.fetch_add(block.len(), Relaxed);
                    if (old + block.len()) / 1_000_000 > old / 1_000_000 {
                        println!(
                            "Replayed {} after {:.1}s",
                            old + block.len(),
                            started.elapsed().as_secs_f64()
                        )
                    }
                }
            });
        }
    });
    index.sort_unstable();
    let lookup = &index;
    println!("Sorted after {:.1}s", started.elapsed().as_secs_f64());
    let next = AtomicUsize::new(0);
    let cursor = &next;
    let splits = AtomicUsize::new(0);
    let collisions = &splits;
    let output = &members;
    thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(move || {
                let mut worker = Scratch::new();
                let mut exact: Vec<(Shape, u32)> = Vec::new();
                loop {
                    let start = cursor.fetch_add(32768, Relaxed);
                    if start >= N {
                        break;
                    }
                    let mut i = start;
                    // Only the worker owning the first entry of a tag
                    // processes it, even across batch boundaries.
                    while i > 0 && i < N && lookup[i] >> 24 == lookup[i - 1] >> 24 {
                        i += 1
                    }
                    while i < (start + 32768).min(N) {
                        let first = i;
                        let fingerprint = lookup[first] >> 24;
                        i += 1;
                        while i < N && lookup[i] >> 24 == fingerprint {
                            i += 1
                        }
                        if i == first + 1 {
                            continue;
                        }
                        exact.clear();
                        for &item in &lookup[first..i] {
                            let id = (item & MASK) as u32;
                            let (shape, pose) = worker.geometry(t, id);
                            let representative = match exact.iter().find(|(key, _)| *key == shape) {
                                Some((_, prior)) => *prior,
                                None => {
                                    exact.push((shape, id));
                                    id
                                }
                            };
                            output[id as usize - 1]
                                .store(representative | ((pose as u32) << 24), Relaxed);
                        }
                        if exact.len() > 1 {
                            collisions.fetch_add(exact.len() - 1, Relaxed);
                        }
                    }
                    if start % 2_097_152 == 0 {
                        println!(
                            "Exact pass at {start} after {:.1}s",
                            started.elapsed().as_secs_f64()
                        )
                    }
                }
            });
        }
    });
    let mut file = BufWriter::new(fs::File::create("runs/groups.tmp").unwrap());
    let mut geometries = 0;
    for (i, m) in members.iter().enumerate() {
        let word = m.load(Relaxed);
        let rep = word as u64 & MASK;
        assert!(rep > 0 && rep <= i as u64 + 1 && word >> 24 < 24);
        if rep == i as u64 + 1 {
            geometries += 1
        }
        file.write_all(&word.to_le_bytes()).unwrap();
    }
    file.flush().unwrap();
    drop(file);
    fs::rename("runs/groups.tmp", "runs/groups.bin").unwrap();
    println!(
        "{} distinct geometries. Separated {} extra shapes in equal-tag buckets. {:.2}s",
        geometries,
        splits.load(Relaxed),
        started.elapsed().as_secs_f64()
    );
}
