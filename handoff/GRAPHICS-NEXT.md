# Graphics: where it stands and what is next (2026-12-11)

Written for the next agent to take over the graphics work (the owner plans to use Codex on `gpt-6.3-astra`). Read this,
then "Pass 4" to "Pass 7 results" in `handoff/GRAPHICS-AUDIT.md`, each with its "Lead review". The top of `AGENTS.md`
has the same state in short form.

## Where it stands

- `main` is live. 608 tests and `tsc --noEmit` pass. All three routes have had their set dressing.
- **Pass 4, all routes, shading only:** smoother speed blur, anti-aliased puddle edges, a clouded Smoky Ridge sky, haze on
  the Harbor day looks, Ridge road wear and gravel shoulder, a toned-down Harbor lawn, Redstone foliage, ruts and berm.
- **Passes 5 and 5b, Harbor and Express:** jersey barriers, lawn-matched grass, leafy shrubs, hedges, palm clusters,
  eucalyptus groves, warehouse doors and trim, baked ground shade.
- **Pass 6, Smoky Ridge:** W-beam guardrails, reflector posts, understory, leaf litter, shoulder stones, boulders.
- **Pass 7, Redstone:** buttes and far mesas rebuilt to match their collision boxes (ledges, cap rock, a talus apron),
  loose rock and berm pebbles, sparse canyon-floor cover. The arrays the physics receives are unchanged and pinned in
  `tests/graphics-pass7.test.ts`.
- **Not measured:** frame time for passes 4 to 7. See "Owed" below.

## How a graphics pass is done here

1. **Baseline.** Start the dev server (`npm run dev`, port 5186) and capture the frames you will change:
   `node scripts/graphics/capture-looks.mjs <label> [slot,slot]`. Default slots: `express-dusk-rain`,
   `harbor-after-rain`, `ridge-day`, `ridge-night`, `rally-day`. Opt-in slots, only when named: `harbor-day`,
   `harbor-golden-hour`, `express-day`, `harbor-night`. `QUALITY=low|medium|ultra` changes the preset (default High).
   Output goes to the git-ignored `.tools/graphics/<label>/`; `summary.json` holds draw calls, triangles and frame
   metrics per frame. A label can be used once.
2. **Earlier baselines are not in git.** `now-20261208`, `p4-final3`, `p5b-final`, `p6-final` and `p7-final` exist only
   on the PC that captured them. If they are missing, capture your own baseline at the commit you start from.
3. **Build in small commits**, one element each.
4. **Final capture at the committed code**, clean tree. Compare its census with the baseline and look at every frame at
   full size. Put before/after pairs in `handoff/graphics-passN-evidence/`.
5. **Gate:** full `npm test` and `node node_modules/typescript/bin/tsc --noEmit` (the tests do not type-check).
6. **Record:** append "Pass N results" to `handoff/GRAPHICS-AUDIT.md`, update this file, and rewrite the top section of
   `AGENTS.md`.
7. **Push `main`.** The owner does not want pushes held for his sign-off; tests and tsc are the gate.

## Rules that have already cost time

- **Physics is off limits.** Routes, colliders, saves, records and handling do not change. On Redstone,
  `loadRallyPresentation` hands `support` and `obstacles` to the physics; `tests/graphics-pass7.test.ts` pins both.
  Records stay within `redstone-rally-v3`.
- **Budget, as a stand-in for the missing speed test.** Per route against the pass-4 frames: High at most +12 draw
  calls and +150,000 triangles; Ultra +16 and +250,000; new GPU texture memory at most 48 MB. Already spent: Harbor +6
  and +80,642 (Ultra +144,314); Smoky Ridge +5 and +82,266 (Ultra +106,826); Redstone +3 draw calls with triangles
  about level (High -31,372 to +23,028; Ultra up to +65,738). Go past this only with a measured speed test.
- **Presets.** Low draws none of the new plants or loose rock; Medium a reduced set. The owner plays on Ultra, which
  has no dynamic resolution, so Ultra must hold up.
- **Night and blue hour.** Nothing new may glow or raise the frame mean. Capture the night slot and compare.
- **Vegetation** is alpha-tested with alpha-to-coverage, never blended, and ground cover casts no real-time shadows.
- **Live build allowlist.** `demo-assets.json` lists every file the live site ships. A new or newly used runtime file
  must be added there and proven with `node scripts/build-demo.mjs`, or it works locally and 404s live. The live site
  also strips unknown URL parameters, so add none.
- **Do not claim what you did not measure.** Twice in these passes a "cars cannot reach it" claim was wrong until it
  was measured end to end. Say what was run, what was looked at, and what is inferred.
- **Mixed line endings.** Some files are CRLF, some LF, a few both. Edit as bytes or with an editor that preserves
  them, and check `git diff --stat` shows only intended lines.
- **The owner edits video on this PC.** While he does: no live game tab, nothing under `scripts/perf/`, one capture at
  a time, heavy CPU steps at below-normal priority.
- **Assets.** Use what is in the repo, Blender (`.tools/blender-4.5.2-windows-x64/`, `scripts/blender.ps1`) and
  generated images. Ask the owner before downloading third-party assets. Purchased sources stay out of the repo.
  Commit editable sources with their generator script, as `assets/blender/rally/` does.

## What is next

**1. New visual enhancements.** The set dressing is done; what is left is quality. The weak spots, by route:

- **Harbor and Express:** warehouse fronts are still the kit facade; nothing says "port" (no cranes, container stacks
  or ships); trees cast no shadow; hedges are plain; the Express dusk sky is a flat wash.
- **Smoky Ridge:** the land beyond 60 m is bare on uphill views; dry grass reads like haystacks up close; no rock faces
  on the cut banks; saplings are stood in for by brush.
- **Redstone:** the big buttes now read as rock but are dark and straight-sided in their bottom metre; the small
  roadside rocks still read as stumps; far mesas are pale through the haze; the ground cover is forest plants, not
  desert shrubs.
- **All routes:** the speed blur is smoother but still shows dashes at the frame edge; there is no ambient occlusion.

**2. Owed checks.**
- The quiet-PC speed A/B for passes 4 to 7, High and Ultra, against `1aa9dd3`. `AGENTS.md` says where the prepared
  builds and runner are and how to remove the worktrees safely. It needs about 45 minutes with the owner's editing
  software closed and no other builds running; ask him first.

## Open owner decisions (both change collision; do neither without his go)

- **Harbor barrier gaps.** The barrier line in `public/assets/harbor/route.json` has 38 openings wider than 2.2 m, so a
  car can drive onto the lawn, where nothing collides.
- **Redstone floating collision boxes.** Each rock's box sits at the ground height under the rock's centre. On 105 of
  the 130 quarry-scale rocks, and 7 of the 27 far mesas, the box's foot hangs above sloping ground on part of its
  outline, so a car can slide under the edge and into the drawn rock (up to about 4.5 m on a quarry rock). Extending
  those boxes down to the ground would close it.
