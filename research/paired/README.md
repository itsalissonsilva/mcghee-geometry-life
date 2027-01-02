# Blind search with paired growth programs

I wanted to see which shapes appear when the same local growth program can reflect a branch, repeat it, change its parameters along an axis or expand until separate branches meet. I drew 18,688 base programs and evaluated every combination of those four switches. This gives 299,008 runs, including a control for each draw with all four switches off.

## What changed

I kept the local frame transformations and the original ten measurements from the first search. The new interpreter uses a finite sequence of two to four stem rules. It samples different programs from the original routing experiment, so the control for this experiment is the corresponding draw with all four mechanisms disabled.

The seed has a local frame at the origin and a nominal radius of 0.1. Each stem continues in its own frame and can emit branches that inherit a length and radius scale. A branch advances to the next rule. The last rule produces no buds. An axis takes one unit of time and child growth begins when the attachment site appears. Playback divides time by the last recorded birth time.

For draw d and mask m, the one-based ID is 16 × (d − 1) + m + 1. The four mask bits have weights 1, 2, 4 and 8 in the order below. All combinations for a draw have identical sampled rule parameters.

1. Reflection gives the entire new branch a companion with a reflected frame. Handedness propagates to descendants.
2. Repetition copies a bud at regularly spaced stations in both directions from its initial station, with angular changes inherited from the rule.
3. Regions divide a stem into two to four zones. A zone can modify bending, width, bud orientation and branch length or suppress branching.
4. Expansion multiplies radii by a local Gaussian profile. Fusion records a graph edge at the deepest relative overlap for each pair of distinct axes, excluding immediate connections at the bud. The surface shows the union of swept spheres. A recorded contact adds no further volume. Fusion does not regulate subsequent growth.

The simulator visits axes in queue order and stops at 256 sites if more growth is pending. The complete run recorded 14,889,274 sites. Of 299,008 runs, 284,242 finished and 14,766 reached the limit with growth still pending. Censoring varies across masks. When comparing two masks, restrict frequency estimates to draws that finished under both.

## Classification

Each archive row contains the site count minus one, a cluster index or 255 for a capped run, and 16 measurements rounded to the nearest 1/255. The six additions to the previous ten are reflection agreement in the seed frame, the number of free ends on a logarithmic scale, concentration of cubed site radii, radial dispersion, junction spread and the displacement between the geometric and radius-weighted centers. These measurements include the sampling density of sites. Counts of runs do not count unique geometries.

I chose 16 groups to fit a contact sheet. K-means uses all completed runs, equal weights and three deterministic initializations with a shared pilot sample. The best initialization by total squared error is refined on all completed rows. Each representative is the actual run closest to the group mean. The clusters explain 53.0% of the variance. The average silhouette using squared Euclidean distances is 0.184, so the boundaries give a rough classification.

## Independent comparison

The generation and clustering script has no import of the two shape tests. The comparison script verifies the sealed archive and reproduces each row before scoring the completed forms. Each test examines the first two principal directions with both assignments and vertical signs. It keeps a passing orientation in preference to a failing one and otherwise selects the largest mean. The six criteria in each test have separate floors and the mean must reach 0.80.

The human test accepted run 104208. The central torso score was 0.658 against a floor of 0.65. The crab test accepted run 144076. Its central body score was 0.704 against a floor of 0.70. Each test accepted one run, so increasing those individual floors by 0.01 would leave both tests without a pass. The crab candidate has three pairs of primary branches that fork again. Counting terminal tips overstates the number of independent appendages. Neither screen tests biological function or establishes an evolutionary attractor.

I followed the crab candidate and 35 matched controls through [52,224 perturbation paths](../attractor/README.md) to test whether the forms returned to their starting neighborhoods.

## Reproduction

Use Node.js 24 on a little-endian host from the repository root.

```sh
node --test research/paired/*.test.mjs
node research/paired/run.mjs
node research/paired/compare.mjs
node research/paired/verify.mjs
node research/paired/build.mjs
```

The first two scripts after the tests verify and preserve any existing sealed results. To generate the archive independently, use a fresh copy without the paired archive directory. The verifier checks all rows, counts and scores against the manifests and replays a systematic subset, every representative and every variant of each accepted draw. The site build writes to `dist/research` and generates `preview/Research.html` for offline use. The Research tab opens the 3,000 extended runs at `#research`. Growth clusters opens at `#research/paired`. A run can be opened with `#research/paired/ID`, optionally followed by `/crab` or `/human` to reveal that test.
