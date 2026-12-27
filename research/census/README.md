# Growth census

I enumerated the finite grammar below to find out how many different programs produce the same geometry. I compared all 11,456,806 programs after eight generations. Their undirected segment sets fall into 2,683,221 distinct geometries under rotations about the starting point.

## Run locally

The last command alone serves the existing results. To regenerate the data from the repository root, I used Node.js 24, a Rust compiler with a working linker for the geometry comparison and Python 3 for the preview. The Rust code uses the standard library.

```sh
node research/census/run.mjs
node research/census/summarize.mjs
node research/census/group.mjs
node research/census/build.mjs
node --test test/models.test.cjs research/census/*.test.mjs
python -m http.server 8733 --bind 127.0.0.1 --directory dist
```

Open [Research](http://127.0.0.1:8733/#research/368/8). Select a point on the logarithmic plot, use arrow keys to move between counts or enter a program ID from 1 through 11,456,806. The arrows below the generation slider step through every program that reaches the selected final geometry. The viewer aligns their final segment sets, so moving the slider back lets you compare how each one grew. The address records the program and generation. The Occupied sites tab shows how the distribution of occupied positions changes during growth.

The runner uses up to three workers by default. Set `CENSUS_WORKERS` to change this or pass `--fresh` to the runner to replace cached results. The run directory depends on the source files used for enumeration, measurement and counting. A completed run writes `runs/manifest.json`. Each subsequent run verifies the stored digests before reusing the corresponding files.

## Search space

The initial state is A at the origin with the identity frame. A program has one to four states with zero, one or two ordered emissions per state, with at most four emissions in the entire definition. Each emission chooses a state, a signed coordinate axis and a proper rotation of a cube. Given position x and frame R, a child at x + R d inherits frame R Q. All children advance synchronously on the next generation. Coincident children still develop independently. The grammar has no scale change, stochastic inputs, neighborhood tests or environmental feedback.

I named states in breadth-first order of discovery, keeping only reachable structures. The first transition to each new state has identity rotation because I can choose that state's local frame. The remaining rotations transform by conjugation when the whole program rotates. The generator tracks the subgroup that preserves each prefix and chooses the least symbol in each orbit. The independent count in `counts.mjs` averages the fixed assignments under all 24 rotations. A reflection can give a separate program.

| Stage | Count |
| --- | ---: |
| Labeled descriptions | 2,310,956,266,468 |
| All states reachable | 222,073,809,697 |
| Canonical state names | 62,870,059,297 |
| Canonical local frames | 274,171,615 |
| Canonical global orientation | 11,456,806 |

Each representative counts once as a program. The sum of the rotation orbit sizes recovers the preceding row. The search covers 188 ordered transition structures. Swapping the order of two children can change the program while preserving the geometry, so multiplicity depends on the grammar.

## Programs per geometry

I count two final geometries as identical if a proper cube rotation about the seed takes one set of lattice segments to the other. Repeated visits, traversal direction, internal states and the times at which segments first appear are irrelevant to this comparison. Mirror images remain distinct unless a rotation relates them.

Exactly four programs generate each of 2,193,622 geometries (81.75%). A further 402,316 geometries have two programs each, and 4,026 have just one. The unit cube has the most programs, 15,770. At generation four, [program 109](http://127.0.0.1:8733/#research/109/4) has reached all eight corners, while [program 113](http://127.0.0.1:8733/#research/113/4) has reached six. By generation eight both produce the same twelve edges.

Each of the 323 rows in [multiplicity.csv](multiplicity.csv) gives a program count k, the number of geometries with that count and their product. Summing the second column recovers 2,683,221 geometries. Summing the third recovers 11,456,806 programs. The plot shows all nonzero frequencies. Each point provides up to eight examples through Next form, and the ID field can retrieve every program.

## Exact comparison

I encoded the 2,064 possible unit segments inside the radius-eight lattice ball as a bit vector. To choose a frame I sum the doubled midpoints weighted by a function of squared distance from the seed. Rotating a shape rotates this vector. I take its lexicographic minimum over all 24 orientations, breaking ties by minimizing the full rotated bit vector. This gives identical keys for rotated copies. Equal keys also imply identical segment sets after rotation.

The comparison uses four threads by default. Set `CENSUS_WORKERS` to change this. The first pass reconstructs each program and checks the final site count, dimension and segment count against the archive. It sorts a compact 40-bit fingerprint together with the program ID. The second pass regenerates full bit vectors for programs with equal fingerprints and compares every bit before merging them. The full comparison separated five extra geometries in shared fingerprint groups in this run.

The low 24 bits of each little-endian word in `runs/groups.bin` store the smallest one-based program ID for its geometry. The upper byte records the rotation index. The site uses a compressed index of the distances between IDs and their representatives. The tests reconstruct all groups from that index and compare them with the archive when present. Independent checks cover all 31 collinear geometries, all 188 transition structures by sampling and both maximum-occupancy forms.

## Observations

At generation eight the mean coverage was 124.061 sites including the seed. The maximum of 433 sites and 496 distinct segments occurred in eight two-state programs, all with transition structure 31. I compared their rooted, undirected segment sets under the 24 rotations and repeated the comparison with each segment labeled by the first generation in which it appeared. Both comparisons partitioned the programs into the same two groups of four. Reflecting the X coordinate of the first form and rotating it reproduces the other form throughout the observation window. The gallery aligns these eight programs to make this comparison visible.

| States | Programs | Maximum sites |
| --- | ---: | ---: |
| 1 | 923 | 386 |
| 2 | 9,026,333 | 433 |
| 3 | 2,351,150 | 225 |
| 4 | 78,400 | 31 |

The total emission budget stays fixed across these rows. In particular, a fourth state consumes another discovery edge, leaving at most one free rotation. These counts describe this grammar and weighting scheme. They do not measure the biological fitness or frequency of such forms.

## Data and checks

The summary in `census.json` stores the resulting distributions, offsets by structure and comparison of the maxima. Rows in `histogram` give generation, number of states, dimension, occupied sites, program count and example IDs. The runner stores one compressed binary file per structure in the ignored `runs/` directory. ID equals the structure's `first` value plus the zero-based row index. Each 19-byte record contains eight little-endian 16-bit values with occupied sites in bits 0 through 8 and dimension in bits 9 and 10, a 16-bit count of distinct undirected segments at generation eight and a byte for the rotation orbit size. Dimension counts the axes along which at least one step occurred.

The tests compare the structure generator with brute-force enumeration of labeled tables, check group actions and orbit counts, replay examples from all 3,059 occupied histogram cells and verify the two mirror groups. When the archive is present, they also verify every file digest and compare a sample of 744 records against an independent Cartesian simulation at all eight generations.

The interface source lives here alongside the harness. The build script produces the static assets in `dist/research/` and a self-contained offline copy in `runs/Research.html`. Only the Research tab loads the census data.
