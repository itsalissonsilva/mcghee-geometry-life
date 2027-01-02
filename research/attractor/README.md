# Does the crab-like form return after perturbation?

I found **little evidence of sustained attraction** around [run 144076](https://morphospace.life/#research/paired/144076/crab) under random changes to the growth rules. I followed 6,137 paths that initially lost the crab resemblance and moved outside the starting form’s neighborhood. Only 32 returned to that neighborhood while passing the crab screen. Two met both conditions at the end, and none maintained both through the final eight steps.

I tested one candidate, selected for its resemblance to a crab, under one random walk. The result concerns local recurrence in this grammar. It leaves open how often independent lineages might converge under selection, and whether the same traits would recur with a different set of developmental rules. The screen counts paired branch tips, which can come from forks on the same primary branch. It omits abdominal folding and biological function.

## Losing and recovering the resemblance

I ran 52,224 paths from 36 starting programs, growing and measuring 1,723,392 forms in total. Each of the four rows below starts with 4,096 independent disturbances of the candidate. The recovery columns count only paths that failed the crab screen immediately after the disturbance. Every walk continued for 32 steps.

| Initial change per coordinate | Still passed | Initial losses | Passed again at least once | Passed at step 32 | Passed throughout steps 25–32 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Up to 0.5% | 904 | 3,192 | 842 (26.38%) | 12 | 0 |
| Up to 2% | 115 | 3,981 | 474 (11.91%) | 20 | 0 |
| Up to 5% | 19 | 4,077 | 105 (2.58%) | 5 | 0 |
| Up to 10% | 2 | 4,094 | 28 (0.68%) | 5 | 1 |
| All four sizes | 1,040 | 15,344 | 1,449 (9.44%) | 42 | 1 |

![Cumulative returns and current passes among paths that initially lost the crab resemblance, shown separately for each disturbance size](recovery.svg)

At the smallest disturbance, **all 4,096 forms stayed within 0.025 of the starting form** in the 16 measured traits, yet 3,192 failed the screen. Of those failures, 2,845 missed the central body threshold. This helps explain why a path could regain the resemblance so quickly. A small change near the threshold can flip the classification.

I also perturbed each of 27 coordinates separately in both directions. At the smallest amplitude, 44 of 54 interventions still passed. At the largest, 25 passed. Changing any one of the four mechanism switches broke the resemblance. For instance, [disabling expansion and fusion](https://morphospace.life/#research/paired/144068/crab) left a mean of 0.801, but the central body score fell to 0.102.

## Did the geometry move back?

For paths starting just outside the original neighborhood, I compared the distance after 32 steps with the distance immediately after the disturbance. I applied the same test around each control’s own starting shape. The table uses a neighborhood radius of 0.05 and starting distances above 0.05 through 0.075. No candidate paths entered that starting band at the smallest disturbance.

| Initial change | Candidate paths in band | Mean change in distance | Control programs in band | Median of control means |
| --- | ---: | ---: | ---: | ---: |
| Up to 2% | 63 | +0.0210 | 14 | +0.0048 |
| Up to 5% | 952 | +0.0190 | 33 | +0.0048 |
| Up to 10% | 761 | +0.0220 | 35 | +0.0065 |

The candidate moved farther away on average at each of these disturbance sizes. Of 1,776 paths in the band, 1,129 crossed back inside at least once and 336 ended inside. The distance cutoff matters. Across all disturbance sizes, paths starting beyond 0.10 moved inward by 0.0164 on average by step 32. Conditioning on a large displacement can itself favor a subsequent decrease in distance.

Across 35,840 control paths, four entered the candidate’s 0.05 neighborhood. All four came from [run 254300](https://morphospace.life/#research/paired/254300). No control path passed the crab screen.

### When both measures agree

I replayed the 51 paths that regained the crab resemblance after initially failing the screen and leaving the 0.05 neighborhood. I checked both measures at every step.

| Recovery among 6,137 paths that lost both | At least once | At step 32 | Throughout steps 25–32 |
| --- | ---: | ---: | ---: |
| Passed the crab screen | 51 | 7 | 1 |
| Passed and within 0.05 at the same step | 32 | 2 | 0 |

For example, trial 695 at 10% passed the crab screen throughout the final eight steps, although it satisfied both tests together only at step 12. By step 32 its distance was 0.0750. The [individual replays](returns.csv) give the distance and both classifications at each step.

## What I perturbed

I used the [sealed paired search](../paired/README.md) and its [original crab criteria](../paired/audit.mjs). Run 144076 was the only pass among 284,242 completed runs. It has 29 growth sites, three rules, reflection, serial repetition and expansion with fusion. Regional differentiation is off. The mean score is 0.883. Its central body score is 0.704 with a minimum of 0.70. The six separate minima and the 0.80 mean threshold stayed fixed.

I selected all 35 other completed runs from Cluster 14 with the same mechanism settings, three rules and 24 to 34 sites. Each comes from a different base program. The controls give a reference for how readily other forms return to their own neighborhoods. They start with different scores, coordinates and distances to the crab criteria.

### Disturbances and subsequent growth

1. I put each continuous parameter on a scale from zero to one using the [original sampling ranges](../paired/grammar.mjs). Lengths, radii, taper, gain, swelling and spread use logarithmic coordinates. Azimuth and phase wrap around a circle. Other coordinates reflect at the bounds. I kept the sign of each branch angle, the discrete choices and any structural zeros fixed. I omitted the unused seed radius, terminal budding parameters and other inactive fields listed in [the protocol](protocol.mjs).
2. At step 0, I changed the coordinates independently by uniform amounts between −a and +a. For example, 2% means a maximum displacement of 0.02 of each coordinate’s range. It says nothing about the percentage change in the grown shape. I generated 4,096 paths for the candidate and 256 for each control at each of four amplitudes.
3. At steps 1 through 32, I added a fresh random change of up to 1% per coordinate to the preceding program and grew the entire shape again. All changes were accepted, even when the score fell. The random walk has no fitness function, memory of a preferred shape or instruction to reverse the initial perturbation. The mechanism switches and number of sites stay fixed, while contacts between growing branches can change.
4. I evaluated every step with the original screen, which tests four orientations. I measured recovery only among paths that failed at step 0. A return requires at least one later pass, an endpoint pass requires passing at step 32, and sustained recovery requires passes at all eight steps from 25 through 32. The three measures use the same denominator. Wilson intervals in the results describe Monte Carlo uncertainty for one starting program at one amplitude.

### Distance in morphospace

I used the same 16 equally weighted [traits](../paired/traits.mjs) as the cluster analysis, rounded to the nearest 1/255. The distance between two forms is the root mean square difference between corresponding measurements. A distance of 0.05 means an RMS change of five percentage points on the normalized scales.

I counted returns to each starting form’s neighborhood at radii 0.025, 0.05 and 0.10. A path must start outside the radius at step 0 and cross inside or onto the boundary later. The primary comparison restricts the step-0 distance to (0.05, 0.075] so that the candidate and controls start at comparable distances from their respective boundaries. Drift is the later distance minus the step-0 distance. Positive values mean movement away from the starting form. Control medians weight each program with an eligible path equally. Pooled counts instead weight paths equally.

## Reproduce the analysis

Use Node.js 24 from the repository root. The checks below validate both sealed input archives, regenerate the individual interventions, replay two paths from every start at every amplitude and rebuild the summaries in memory.

```sh
node research/paired/verify.mjs
node --test research/paired/*.test.mjs research/attractor/*.test.mjs
node research/attractor/report.mjs --check
```

For a full replay, run `node research/attractor/run.mjs --check`. In a fresh directory containing the source and paired inputs without the generated results, run `node research/attractor/run.mjs` followed by `node research/attractor/report.mjs`. The commands compare existing files and fail on a mismatch. The seed combines the protocol version, run ID, disturbance amplitude in thousandths and zero-based trial number. Worker order has no effect on the output.

## Data

- [results.json](results.json) contains the input seals, settings, counts, 95% confidence intervals, signed changes in distance and checksums. The six failure counts follow the order of the crab screen, with the mean threshold seventh. A path can miss several thresholds.
- [by-start.csv](by-start.csv) has one row per run and amplitude. The `shell_` fields restrict the analysis to the primary distance band. Empty fields indicate no eligible paths.
- [probes.csv](probes.csv) records the four individual switch changes and both directions of every one-coordinate perturbation. Rule indices start at zero.
- [paths.csv.gz](paths.csv.gz) has one row per trajectory. Read `failures0` and `crab_0_to_32` as strings to preserve leading zeros. A one indicates a failed criterion in the former and a passing step in the latter. The `ss` values are sums of squared byte differences from the starting form. Divide their square roots by 1,020 to get RMS distance. The last column instead measures the closest approach to run 144076 over the entire path. The checksum covers the uncompressed CSV.
