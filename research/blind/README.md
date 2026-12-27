# Blind search over growth rules

I wanted to see which forms I could find by running growth programs without showing them an example to reproduce. I used the continuous grammar from the earlier trace experiment, kept the simulator and removed the fit from the search. Each program begins with the same site at the origin, the identity frame and a radius of 0.1.

## First run

| Stage | Programs | Sites evaluated | Completed | Capped |
| --- | ---: | ---: | ---: | ---: |
| Screen, up to 256 sites | 299,008 | 54,681,818 | 130,917 | 168,091 |
| Extended, up to 8,192 sites | 3,000 | 3,758,941 | 2,748 | 252 |

The extended runs replay a subset of the first stage from the seed. The run took 178.5 seconds on five local Node.js workers. I used the same JavaScript simulator for selection and browser replay to avoid differences between numerical implementations.

## What was enumerated

For each state I allowed one child, two ordered children or a conditional choice between those two. Slot zero has a shared destination across both outcomes. With one state this gives three possibilities. With two states each state has 2 + 4 + 4 choices of output destinations. Three choices for the first state never reach the second, leaving 7 × 10 combinations. The count of 73 refers to syntactically reachable routings. A condition can still prevent the second state from appearing in a particular run.

I drew 4,096 settings per routing, with separate pseudorandom streams indexed by program ID. Within each routing the first step length occupies a different logarithmic interval between 0.14 and 1.4 for each draw. The other choices in `sample.mjs` include shared and independent steps, opposed bends, rotations, scaling, threshold tests, spacing offsets, clocks and periodic links. The enumeration covers the routing choices. Frequencies depend on these parameter distributions and the limits of the run.

Growth proceeds in breadth-first order until the time horizon of 1 or until the next complete emission would exceed the budget. A fork can leave one place unused. The map reports program counts. Two programs can coincide on an axis pair, share the same ten measurements or even produce the same geometry. None of those counts establishes the number of unique shapes.

## Selection and interpretation

I reserved 300 pseudorandom controls without replacement before inspecting any forms. For each remaining program I divided each of ten normalized measurements into six equal intervals. This gave 107,226 occupied cells. I kept one representative per cell by maximizing

```text
(sum of squared distances to centroid)^2
/ ((number of sites + 16) × sum of fourth powers of those distances).
```

Starting with the best score, I repeatedly chose the representative farthest from its nearest previously chosen neighbor until I had 2,700. I added the controls and ran those 3,000 programs with the larger budget. The control IDs are the last 300 entries in `archive/ids.json`. Keep the controls separate when estimating frequencies because the diversity selection preferentially retains unusual combinations.

The comparisons use the root mean square difference of ten traits. Breadth and depth are ratios of principal spreads. Mean bend, directness and alignment describe the sequence of displacements. The remaining traits measure fork and crossbar density, average logarithmic changes in step length and radius, and thickness relative to the incoming step. The definitions are in `measure.mjs`. All have equal weight. Click a point or enter an ID to replay its program, choose any pair of axes and inspect the nearest neighbors in the ten-dimensional space. The JSON button exports the full program, stage limit and stored measurements.

## Separation from the examples

The run and the verification step import no reference generators. The manifest pins the discovery sources and compressed results by SHA-256. The site loads the separate comparison code on Reveal, and the offline page keeps that code inactive until requested. The nine synthetic examples are reindexed in breadth-first order and clipped to the selected site budget. Changing filters restricts the candidates, while the reference markers stay visible.

A small distance does not imply a match in topology or a shared developmental mechanism. The descriptors discard information, including absolute scale and handedness. All candidates initially use a tube rendering. For a single chain you can also inspect the surface swept by oriented sections. That display choice does not enter the distance. The existing grammar was designed with prior knowledge of the examples, including a model of inherited spacing, so the search is blind to the target data within that grammar.

## Reproduction

From the repository root, with Node.js 24 on a little-endian host, run

```sh
node research/blind/sample.test.mjs
node research/blind/run.mjs
node research/blind/verify.mjs
node research/blind/build.mjs
```

The runner verifies and preserves an existing archive. To regenerate independently, use a fresh copy of the sources without the archive or work directories. Checkpoints under `work/` are keyed by source fingerprints. The audit checks every stored record, repeats selection, and replays 445 screened programs and all 3,000 extended programs. The binary rows are little-endian unsigned 16-bit values in the order defined by `encode` in `measure.mjs`. Each screen row has ID equal to its one-based index. Extended IDs follow the order in the JSON file.

The build writes the site assets under `dist/research/` and a self-contained copy at `research/blind/preview/Research.html`. The site route is `#research`, with individual programs at `#research/atlas/ID/extended` or `#research/atlas/ID/screen`. The earlier trace-fitting and lattice experiments remain available from the bottom of the page.
