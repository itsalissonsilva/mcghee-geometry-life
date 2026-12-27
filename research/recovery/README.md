# Recovering growth rules

I wanted to know how much of a branching crown, a coiled aperture or a helical sheet I could reconstruct from the first part of its growth. The Research tab runs a separate fit for each example. All fits use the same grammar, and each fitted program grows again from one measured seed.

## Reproduce the experiment

Run these commands from the repository root with Node.js. No dependencies or census files are needed.

```sh
node research/recovery/build.mjs
node research/recovery/test.mjs
```

The build writes the static JS and CSS to `dist/research/` and a self-contained preview to `research/recovery/preview/Research.html`. On the site, `#research` opens the experiment. Numeric routes still open the earlier lattice census. The two experiments have different definitions of geometry and their counts cannot be combined.

For example, `#research/bryo/2/50` selects the third colony and fits through half of its growth time. Change 50 to 64 to see the effect of more observations. New sample adds an integer seed to the URL so you can repeat the same draw. The sliders change the fitted program in memory. Program JSON exports the current seed and rules, including any edits.

## What the fit can see

The reference equations in `benchmarks.mjs` describe idealized examples inspired by McGhee's discussion of theoretical morphology. They use deterministic equal bifurcations, enlarging circular apertures and a branching helical sheet. The growth schedules are modeling choices. None of the observations come from a fossil specimen.

The crop retains the measured time, position, oriented frame, radius, parent, sibling order and visible crossbars. It renumbers sites to remove gaps in the original index sequence. The fitter receives no organism name, preset values, sampling seed, rendering choice or later observations. Only the renderer uses the measurement type to choose between tubes and a surface through successive circles.

I assume complete observations through a known time, with a common end time of 1. The cutoff at 0.64 leaves 224 of 256 plant sites unseen because most of the sites appear in the last few divisions. Every site has a measured frame, so the problem is simpler than inferring a growth program from an unlabelled final surface.

## Grammar

A site has position p, a local frame F, a radius r, a state and an age k. Each emitted child has a local step d, a rotation Q, a step multiplier q, a radius multiplier s and a destination state. Its base update is

```text
p′ = p + F d q^k
F′ = F Q
r′ = r s
```

Age advances by one on a continuation and resets on a state change. Growth follows an elapsed time increment or a layer clock, which permits sites born at different times to extend to the same layer. One threshold on age, time, height, radius, last step length or estimated neighbor span may change the number of children from one to two. Growth ends at the time limit.

When a tip produces both a continuation and a new state, the latter can inherit the rigid motion from the tip to its continuation. The span sensor extrapolates it by one local interval in each direction and measures the distance between the resulting points. A fork divides this interval and may offset each child along the inherited motion by a fitted fraction. This approximation assumes local regularity. It does not measure collisions or track actual nearest neighbors. A separate rule may link consecutive sites of the same age and state in birth order.

## Search and evaluation

The search in `fit.mjs` tries one single-state routing and all 16 two-state routings of two ordered child slots. These include redundant assignments when a slot is unused. It scans possible threshold cuts, compares clocks, fits local rotations and displacements, compares constant steps with geometric scaling and tests periods from one through eight for crossbars. Each routing is ranked on observed local updates, branch counts, timing and crossbar errors, with a small complexity penalty. The continuous parameter estimates are fitted analytically. This is a bounded inference experiment. It does not enumerate the continuous grammar or establish uniqueness.

The simulator in `grammar.mjs` needs only the exported program and the end time. The evaluator in `evaluate.mjs` then scores the withheld suffix. A hit requires the same ordered path, position within 0.00001 of the full reference diagonal, relative radius error at most 0.00001, each frame axis within 0.00001 in Euclidean distance and time within 0.000001. The site score is 2 × hits divided by the combined number of reference and predicted sites. Positional RMS uses only addresses present in both traces. Crossbars are compared as unordered pairs of paths. The trait measurements in `traits.mjs` run after prediction and have no role in selection.

At 64% of elapsed growth time, the nine presets reproduce all withheld sites and crossbars within tolerance. The flat-tier colony shows why matching the geometry cannot uniquely identify a rule. At 50%, the fitted spacing threshold is about 1.744. The resulting program produces 192 extra sites. At 64%, the estimate rises to about 1.811 and the predicted branching schedule matches even though the synthetic reference used 1.8.

The tests also alter the withheld suffix, strip labels, change the drawing type, transform the coordinate frame, replay serialized programs and fit an alternating sequence outside the gallery. These checks measure recovery under the supplied assumptions. I have not tested noisy observations, missing parent connections, biological fitness or the prevalence of these programs in a census.
