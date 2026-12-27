# The Geometry of Possible Life

[Open the interactive site](https://possible-life-morphospace.itsalissonsilva.chatgpt.site/)

I built this companion to George McGhee’s [*The Geometry of Evolution*](https://doi.org/10.1017/CBO9780511618369) to explore how a change in the way an organism grows can improve one function at the expense of another. In a branching plant, for example, spreading the stems apart reduces the amount of shade they cast on one another, but it can also lower the height from which the plant releases its spores.

## Read a landscape

Start with [plants](https://possible-life-morphospace.itsalissonsilva.chatgpt.site/#landscape/plants) and run selection. Each numbered point represents a population. At each step the model tests nearby forms and moves the point to one with a higher score. Move the slider toward spore dispersal and run the same experiment again to see how the paths change.

The bars give the two task scores for the selected population. The surface height is their weighted geometric mean, and changing the weights changes which form a population can reach by following an uphill path. **Inspect form** opens the corresponding three-dimensional model. **How it works** gives the assumptions, equations and sources for each landscape.

| Group | What varies | What the model compares |
| --- | --- | --- |
| [Plants](https://possible-life-morphospace.itsalissonsilva.chatgpt.site/#landscape/plants) | Branch angle and rotation between forks | Projected stem area exposed to sunlight and mean squared spore release height |
| [Bryozoans](https://possible-life-morphospace.itsalissonsilva.chatgpt.site/#landscape/bryozoans) | Branch angle, helix rise and fork spacing | Food capture and the flow of water through a colony |
| [Shells](https://possible-life-morphospace.itsalissonsilva.chatgpt.site/#landscape) | Distance from the coiling axis and whorl expansion | Drag in water and the gain in diameter per turn |

The scores estimate performance under simplified assumptions. In the bryozoan model, for instance, I used the limits on surface area and branch density [reported by McGhee](https://eps.rutgers.edu/images/Publications_PDFS/McGhee2015.full.pdf#page=3) to construct two response curves. The curves illustrate how the tradeoff could arise. The study does not establish the position of the peak.

## Run locally

The browser loads the files in `dist/` directly. From the repository root, serve that directory with Python 3 or another static file server.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [localhost on port 8000](http://127.0.0.1:8000/). To host a copy, use `dist/` as the document root.

## Test and regenerate the models

The repository includes the generated images and plant measurements. The tests and generators use the standard library in Node.js 22 or later.

```sh
node --test test/models.test.cjs
```

After editing the geometry in `dist/growth.js` or `dist/shell.js`, run `node render.cjs` to redraw the specimens and maps. You can also pass a single group, for example `node render.cjs bryo`.

If the plant geometry changes, run `node plants.cjs` to recompute light interception and release heights for the 961 sampled plants in `dist/plants.js`. The shell drag measurements and interpolation are in `dist/drag.js`. The scoring functions and the search for neighboring forms are in `dist/performance.js`.
