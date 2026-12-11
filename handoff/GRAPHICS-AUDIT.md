# Graphics audit and plan to premium 2.3 (2026-09-29)

Audited commit: `cb087dec84f0a068f862a37ce566803eb4f7a17f`. Skill: `threejs-aaa-graphics-builder` (visual scorecard,
technical-art budgets, calibration anchors). Status: **audit only, no runtime change.** The plan below is not started;
each pass needs the owner's go. Shareable page (private until shared): https://claude.ai/artifact/7Zf4Ymk48r7UndpYESccSx

This complements Codex's broader QA audit of the same commit (`handoff/threejs-audit-20260929/`, local and untracked):
phone HUD clipping, touch handbrake, storage-denied Rally crash, canyon-dirt texture size, favicon 404. Those findings
stand and are not repeated here. This audit goes deeper on graphics and verifies causes live.

## Bottom line

Desktop race play scores **1.85 / 3** against the skill scale (premium = every category ≥ 2 **and** average ≥ 2.3).
Vehicles, HUD and the showroom are strong. The race scenes are held back mainly by **light and atmosphere**: nothing
in the scenery is grounded, one route loses its fog, night is lit like dusk, and the wet-weather effects read wrong.
The showroom already meets the bar because it fakes contact shadows; the race scenery does not.

## Verified findings

| # | Finding | Evidence | Cause |
|---|---|---|---|
| 1 | **Scenery is ungrounded.** No ambient occlusion anywhere; sun shadows exist only in a 48 m square around the car, so trees, rocks and buildings beyond ~25 m cast nothing. | [ridge-day](graphics-audit-evidence/ridge-day.jpg), [rally-quarry](graphics-audit-evidence/rally-quarry.jpg) | `src/presentation/chase-shadow.ts:4` single chase map, no cascades; no baked scene AO exists (the kit's glTF AO maps are tiling-texture detail such as `concrete_pavement_02_AO`, correctly dropped when `surface-materials.ts:27` swaps the texture set); `driving-contact.ts` contact blobs cover tyres only. |
| 2 | **Rally fog is overwritten (bug, confirmed live).** Rally's warm canyon haze is replaced by Harbor's cool fog that starts at 400 m; Rally vegetation ends at ~420 m, so the stage has almost no depth haze and the mesas read as flat grey cut-outs. | Live scene read: `Fog #b9cbd6 400–1400` instead of `FogExp2 #c3bbac .00165` ([measurements](graphics-audit-evidence/measurements.json)) | `src/rally/presentation.ts:24` sets fog at load; `src/presentation/harbor-lighting.ts:10` (called at `src/express.ts:186`) always replaces `scene.fog`. |
| 3 | **Ridge night is day-for-night.** Headlights brighten the road ahead by only ~9% (mean luminance 38.2 → 41.7 of 255); moon and sky fill already light the road. | [ridge-night](graphics-audit-evidence/ridge-night.jpg), [live](graphics-audit-evidence/live-ridge-night.jpg), [measurements](graphics-audit-evidence/measurements.json) | Moon 0.85 + hemisphere 0.95 + exposure 1.15 (`src/ridge/presentation.ts:66,77`) vs 180 cd headlight spots with decay 2. The repo's `clear-night` HDR is unused. |
| 4 | **Wet spray looks like glowing hover-thrusters.** | [crop-wet-spray](graphics-audit-evidence/crop-wet-spray.jpg), [live bend](graphics-audit-evidence/live-express-bend.jpg) | `src/presentation/vehicle-effects.ts:18-20` replaces the authored rooster-tail atlas with a round procedural mist tinted light blue (`#b5d4e5`); all particles are round point sprites, so spray cannot streak. No falling rain exists in rain looks. |
| 5 | **Lamp reflections look like small fires on the road.** Pixel A/B with the sodium lamps' emissive set to 0 removes the orange road patches (613 → 550 px; the rest are the car's tail lights). | [crop-lamp-reflections](graphics-audit-evidence/crop-lamp-reflections.jpg), [measurements](graphics-audit-evidence/measurements.json) | Crisp planar mirror reflection cut by a blotchy puddle mask (`src/presentation/race-asphalt.ts`). Real wet asphalt stretches lights into vertical streaks. |
| 6 | **World authoring weak spots.** Rally sandstone reads as stacked barrels; Ridge asphalt meets dirt with no shoulder and trees are evenly spaced; Original Harbor has a flat untextured green plane and 28-triangle box barriers. | [crop-rally-rocks](graphics-audit-evidence/crop-rally-rocks.jpg), [ridge-day](graphics-audit-evidence/ridge-day.jpg), [harbor-day](graphics-audit-evidence/harbor-day.jpg) | Three near-identical generated buttes (`scripts/build-rally-scenery.py:49`). Unused existing assets could fix much of this: `dry-grass` set, P11 rocks 2–5 (Ridge uses 0–1), `shoulder-blend-weights.ktx2` + `placement.json`. |
| 7 | **Dark player silhouette in chase view.** Black rider and the black Rally Ryker merge into one shape. | [rally-pine-bowl](graphics-audit-evidence/rally-pine-bowl.jpg) | No rim or back light separating the player from the background. |
| 8 | Minor: boost/launch exhaust flames do not move with the car; Ridge road uses legacy JPG asphalt without P11 decals or wet support; Low has no anti-aliasing. | code | `vehicle-effects.ts:120` flame velocity ignores car velocity (rivals have `exhaust:false`, `express.ts:176`, so this only affects player boosts); `ridge/presentation.ts:85`. |

Correction during the audit: the orange road blobs were first suspected to be exhaust flames. The lamp A/B proved they
are lamp reflections (finding 5). The flame velocity issue is real but minor.

## Scorecard (desktop active play, High)

| Category (racing equivalent) | Codex audit | This audit | Evidence |
|---|---:|---:|---|
| Art direction | 2 | 2 | Strong brand and HUD, distinct locations; race scenery below the showroom's finish. |
| Hero: vehicles and rider | 2 | 2 | Detailed models, clear-coat paint; rider and dark bodies go black in chase view. |
| Track edges and rivals | 2 | 2 | Real rival models, tags, distance boards; Harbor barriers are boxes. |
| Drift and position feedback | 2 | 2 | Drift zones, score pop-ups, shift light. |
| World | 2 | **1.5** | Barrel rocks, flat backdrops, even tree spacing, flat Harbor grass. |
| Materials | 2 | 2 | Paint, P11 asphalt decals and wet shader good; no baked contact shading on scenery. |
| Lighting | 2 | **1.5** | No AO, near-only shadows, Rally fog lost, day-for-night Ridge. |
| VFX | 2 | **1.5** | Good pooled system; the most visible effect (spray) reads wrong; no rain. |
| UI / HUD | 2 (phone 1) | 2 (phone 1) | Phone portrait clipping is an automatic premium fail (Codex finding 1). |
| Performance evidence | 2 (phone 1) | 2 (phone 1) | Census and sustained runs exist; 2.4–3.5 M triangles vs 750 k starting budget. |
| **Average** | **2.0** | **1.85** | Premium needs every category ≥ 2 and average ≥ 2.3. |

Renderer counts are Codex's census of the same commit (not re-measured here): draw calls 144–401, triangles
0.97–3.47 M, textures 61–144 per route on desktop High.

## Plan to 2.3

Three passes, cheapest visual lift first. Each pass: fixed before/after capture set at the same route positions
(desktop 1600×900 High; Harbor, Express dusk-rain, Ridge day and night, Rally), re-score, renderer census, and the
existing sustained performance gates re-run (Harbor dusk-rain High/Ultra, Ridge High). Physics, routes, colliders,
saves, products and handling stay untouched.

### Pass 1 — Depth and light (target: Lighting 2.5, World 2, Hero 2.5)

1. Rally fog: route-owned fog survives the shared lighting rig; tune the canyon haze so mesas soften into distance.
2. Ridge night relight: cut moon and sky fill, give headlights a shaped beam (light texture) and longer throw, make
   rival lights read, evaluate the unused `clear-night` sky. Check Harbor/Express night looks with the same rule.
3. Grounding: soft contact darkening under trees, rocks, barriers and building bases, and a load-time static sun shadow
   for scenery beyond the car's shadow range (riskiest item, measure).
   Prefer baked/static solutions over a screen-space AO pass: Harbor High's worst-1% margin is modest (~15 of 16.6 ms).
4. Player separation: subtle rim light on the player's rider and vehicle only.

### Pass 2 — Wet weather and effects (target: VFX 2.5, Materials 2.5)

1. Spray: streaks stretched along travel using the authored rooster-tail sheet, lit by the scene instead of light blue.
2. Wet road: lamp and sky reflections stretched into vertical streaks; puddle mask follows wheel tracks and low spots.
3. Falling rain in rain looks (camera-attached instanced streaks) and puddle splash rings.
4. Boost flames inherit car velocity; check Rally dust plume at speed.

### Pass 3 — World and HUD finish (target: World 2.5, UI 2.5, Art direction 2.5)

1. Ridge: gravel shoulder strip blending into forest floor (existing shoulder weights/placement data), tree clusters
   and clearings, rocks 2–5.
2. Rally: varied sandstone boulders (existing P11 rock kit tinted, scale variety) replacing the barrel shapes; hazier mesas.
3. Original Harbor: `dry-grass` set on the flat green, detailed jersey barriers (bevels, scuffs, stencils), broken-up warehouse block.
4. HUD coaching priorities: centre-screen hints never stack on the driving line.

### Projected scores (targets, re-scored after each pass)

| Category | Now | After 1 | After 2 | After 3 |
|---|---:|---:|---:|---:|
| Art direction | 2 | 2 | 2 | 2.5 |
| Hero | 2 | 2.5 | 2.5 | 2.5 |
| Track edges and rivals | 2 | 2 | 2 | 2 |
| Drift and position feedback | 2 | 2 | 2 | 2 |
| World | 1.5 | 2 | 2 | 2.5 |
| Materials | 2 | 2 | 2.5 | 2.5 |
| Lighting | 1.5 | 2.5 | 2.5 | 2.5 |
| VFX | 1.5 | 1.5 | 2.5 | 2.5 |
| UI / HUD | 2 | 2 | 2 | 2.5 |
| Performance evidence | 2 | 2 | 2 | 2 |
| **Average** | **1.85** | **2.05** | **2.2** | **2.35** |

Phone is a separate target: it reaches "every category ≥ 2" only with Codex's phone HUD fix (proposal checkpoint B)
and real-device performance evidence on reference phones.

## Pass 1 results — depth and light (2026-09-29, owner go; desktop first)

Before/after pairs are in `graphics-pass1-evidence/`: same controlled-clock frames, game canvas only, High, 1600×900,
RTX 4080. Tool: `node scripts/graphics/capture-looks.mjs <label> [slot,...]` against the dev server (output in the
ignored `.tools/graphics/<label>/`, with canvas metrics and the renderer census per frame).

What changed:

1. **Redstone keeps its canyon haze.** The race re-applies the rally's fog after the shared rig (`express.ts`); tuned
   to `#a88a70`, density .00135 so mesas stay sandstone-red in the distance instead of washing out
   ([tuning grid](graphics-pass1-evidence/rally-haze-tuning.jpg)).
2. **Ground light** (`src/presentation/ground-light.ts`), ground and road materials only, zero draw calls:
   - *Baked scenery shade*: one top-down texture baked at load (Ridge: 2,953 trees in ~206 ms; 2048² on High/Ultra,
     1024² on Low/Medium). Tree/rock sun shadows fade in beyond the chase shadow map, so shade no longer pops in
     ~25 m ahead of the car; contact darkening grounds trunks, rocks, huts everywhere.
   - *Headlight pools* for every car, only in sunless looks (Ridge blue hour, Harbor/Express Night and Night-rain).
     Tried at dusk too and rejected: a matte pool greys out wet asphalt while the sky still lights the road.
3. **Smoky Ridge late sun with shape**: sun 3.3 over sky fill 0.6 (was 3.0/1.1), world-only reflections trimmed
   (cars keep theirs), exposure 1.08. The old balance let the sky outweigh the sun, so no shade could read.
4. **Smoky Ridge blue hour** that looks like blue hour: moon 0.25 / fill 0.32 (was 0.85/0.95), world reflections
   0.4, far tree cards dimmed to match (`NIGHT_IMPOSTOR`). The sky glows, the ground drops, tail lights and pools read.
5. **Rider rim** (`raceRiderRim`, races only): a Fresnel edge tinted by the route haze keeps the black-clad rider's
   shape against dark bodywork ([crops](graphics-pass1-evidence/rider-rim-and-lights-crops.jpg)).

Renderer census: main-scene draw calls identical before/after on every route (Express 498/355, Harbor 337/474, Ridge
317/302, Rally 142–145). Added cost is one texture fetch plus a short loop in ground/road shaders, and the bake texture
(~21 MB GPU with mipmaps on High, ~5 MB on Low/Medium). Tests: `tests/graphics-pass1.test.ts` (7), full suite green.

**Performance: NOT yet qualified.** The sustained gates (`scripts/perf/sustained.mjs high uncapped`, packaged build,
2560×1440) ran while the owner's PC was busy (Premiere Pro, Photoshop, Creative Cloud open; 12.6 of 16 GB GPU memory
in use), and every route was far slower than its recent quiet-machine record, including Harbor, which pass 1 barely
touches (no ground-light patch; rider rim only):

| Route (High) | This busy run | Recent quiet record | Gate (worst 1%) |
|---|---|---|---|
| Harbor dusk-rain | avg 9.40 ms, worst 1% 25.9, scale 0.6 | avg 6.10, worst 1% 9.67, scale 1.0 (race premium) | fail |
| Express dusk-rain | avg 6.75, worst 1% 18.5 | avg 4.44, worst 1% 13.42 (race premium) | fail |
| Ridge day | avg 6.77, worst 1% 88.8, 63 frames >100 ms, max 1.47 s | avg 6.23, worst 1% 13.21 (Codex audit, this morning) | fail |

Ridge blue hour and Redstone were stopped (owner chose to re-run on a quiet PC). Next step, owner closes Premiere and
Photoshop: build the unchanged commit and pass 1, run Harbor and Ridge back to back (~20 min). Push only if they match.
(Done after all three passes; see "Quiet-PC A/B results" below.)

Re-score after pass 1 (desktop, High): Art direction 2, Hero **2.5** (rider holds its shape; night lights read),
Track/rivals 2, Feedback 2, World **2** (Ridge and Redstone read as shaded, layered places; authoring weak spots
remain for pass 3), Materials 2, Lighting **2.5** (Ridge day shade, blue hour, canyon haze, night pools, rim; Harbor
and Express dusk unchanged), VFX 1.5, UI 2, Performance evidence 2. **Average 2.05.** Not premium yet: VFX is still
below 2, which is pass 2's job.

Still open from pass 1, carried into later passes rather than dropped: grounding for Harbor/Express scenery
(buildings, barriers, palms; pass 3), evaluating the unused `clear-night` HDR for the night looks (pass 2), and
phone-width checks of the new looks (phone target is separate).

## Pass 2 results — wet weather and effects (2026-09-29, local, not pushed)

Evidence in `graphics-pass2-evidence/` (before = the pre-pass-1 frames; after = pass 1 + 2).

1. **Tyre spray** (`src/presentation/wet-spray.ts`): the round light-blue point sprites are replaced by streak quads
   along each particle's velocity (longer with speed, wider with age), broken up by noise, lit by the route's haze
   colour, and faded within ~3 m of the chase camera (the spray trails back towards it). Same 160-particle pool, one
   draw. The authored `water-rooster-tail` atlas is not used: it is a small radial starburst per frame.
2. **Wet-road reflections** (`race-asphalt.ts`): a five-tap vertical smear of the planar reflection, long on damp
   asphalt and near-mirror in standing water, and damp asphalt reflects more (0.3, was 0.07). Sodium lamps now lay the
   classic long orange streaks down a wet night road instead of flame-shaped blobs ([night-rain](graphics-pass2-evidence/express-night-rain-after.jpg)).
3. **Headlight pools are dry-road only** (`headlightPoolStrength`): on wet asphalt a matte pool read as a grey floodlit
   patch; the streaked reflections carry the lights there.
4. **Boost and launch flames** inherit 90% of the car's velocity, so they trail the exhaust instead of hanging in the air.

Correction to the audit: the rain looks are authored as *after rain* ("Dusk, after rain", "Night, after rain"), so
falling rain and splash rings were not added; that would change the art direction. The unused `clear-night` HDR was
evaluated and not adopted: it exists only at 1K (too soft for a visible sky) and 8K (75.6 MB), and the analytic night
sky is a deliberate original; adopting it needs a 2K build and an art-direction decision.

Draw calls unchanged (Express 498/355, Harbor 337/474). Cost to measure in the quiet A/B: five reflection taps per wet
road pixel on High/Ultra (the planar pass is already skipped on Medium/Low). Tests: `tests/graphics-pass2.test.ts`,
full suite 562/562.

Re-score after pass 2 (desktop, High): Materials **2.5** (wet asphalt now reads as wet asphalt at dusk and night),
VFX **2** (spray, flames and sparks read as intended; drift sparks are still small), the rest as after pass 1.
**Average 2.15, and every category is now at 2 or above.** Premium still needs 2.3: pass 3 (world and HUD finish).

## Pass 3 results — world and feedback finish (2026-09-29, local, not pushed)

Evidence in `graphics-pass3-evidence/`.

1. **Smoky Ridge groves and clearings**: the two roadside tree rows are thinned by a position-based noise along the road
   (the far row stays denser), so the even avenue opens into clearings with views across the valley
   ([groves](graphics-pass3-evidence/ridge-groves-900.jpg)). The shared random sequence is untouched; Ridge trees are
   not colliders.
2. **Redstone rock variety**: each sandstone butte gets its own proportions (width ±20%, height -25/+35%) and a slight
   lean, deterministic per placement; colliders keep their original scale/stretch
   ([rocks](graphics-pass3-evidence/rally-rocks-2520.jpg)).
3. **Race surfaces** (`surface-materials.ts`, race-only `RaceSurface` option; showroom and workbench unchanged): turf
   gets large lush/dry patches and less grazing-angle sky sheen (the sheen had washed the Harbor field to one tone); on
   the flat routes (Harbor, Express) walls, barriers and posts get a soft grime line in their lower 45 cm
   ([field and barriers](graphics-pass3-evidence/harbor-field-and-barrier-grime.jpg)). Improvement on the Harbor field is
   modest: from road height, patches compress into bands. Real ground cover (grass tufts) is the next step there.
4. **Drift sparks** are additive streaks along their velocity instead of 5.5 cm points, so the tier colour reads at
   chase distance ([tier 2](graphics-pass3-evidence/drift-sparks-tier2.jpg)).
5. **One coaching line at a time**: the one-time drift hint waits for the first-drive coach hint to clear instead of
   stacking over the car.

Draw calls: one fewer than before on every route (idle sparks no longer submit a draw). Tests:
`tests/graphics-pass3.test.ts` (3), full suite 565/565.

## Scorecard after passes 1–3 (desktop, High; quiet A/B done, see below)

| Category | Audit | Now | Evidence |
|---|---:|---:|---|
| Art direction | 2 | 2.5 | Each route has its own light: canyon haze, late sun and blue hour, wet dusk and night streaks, overcast after rain. |
| Hero: vehicles and rider | 2 | 2.5 | Rider rim; tail lights and pools read at night. |
| Track edges and rivals | 2 | 2 | Barrier grime; rival lights and pools at night; barriers are still simple shapes. |
| Drift and position feedback | 2 | 2 | Tier sparks and hint queue help; no new systems. |
| World | 1.5 | 2.5 | Shade and haze, Ridge groves and vistas, rock variety, turf patches. Weakest: Harbor/Express block buildings, the flat Harbor field. |
| Materials | 2 | 2.5 | Wet asphalt reads as wet asphalt; contact darkening. |
| Lighting | 1.5 | 2.5 | Sun/sky balance, baked shade, blue hour, night pools, rim. |
| VFX | 1.5 | 2.5 | Streak spray, streaked reflections, trailing flames, visible tier sparks; all event-driven and pooled. |
| UI / HUD | 2 | 2 | Unchanged apart from the hint queue; phone portrait remains 1 (separate target). |
| Performance evidence | 2 | 2.5 | Census every pass, plus a quiet-PC A/B against the pre-pass build: Harbor unchanged, Ridge 4% faster, Redstone steady 60 fps at normal cadence. |
| **Average** | **1.85** | **2.35** | Premium: every category ≥ 2 and average ≥ 2.3. Past the line, by this scorecard. |

What would move it further: Harbor ground cover and building detail (world 3), a HUD polish pass, and the phone target.

## Quiet-PC A/B results (2026-09-29): no regression, all road gates pass

Owner's PC with Premiere and Photoshop closed (Chrome and Dropbox still running). Two fresh packaged builds, served side
by side and measured with the same harness:
- Baseline `3432998`: before pass 1, built in a sparse worktree.
- Head `6d69b9e`: passes 1-3, the feel pass and today's fixes; this is the live build.

Runs alternated baseline/head so drifting background load hit both. Summary numbers are in
`perf-ab-20260929/summary.json`; the runner is `.tools/graphics/perf-ab.sh` (local tool).

| High, 2560×1440, uncapped | Baseline avg / worst 1% / max | Head avg / worst 1% / max | Verdict |
|---|---|---|---|
| Harbor dusk-rain | 6.81 ms / 10.54 / 24.6 | 6.83 ms / 10.81 / 31.7 | Same (+0.3% avg); both pass |
| Smoky Ridge day | 5.34 ms / 14.81 / 41.4 | 5.15 ms / 13.05 / 34.2 | Head 4% faster (grove thinning); both pass |
| Redstone, lap 1 | 1.91 ms (524 fps) / 14.24 / 211 | 2.09 ms (480 fps) / 12.99 / 214 | Head ~9% more frame time at ~500 fps |

Gates: average 10 ms, worst 1% 16.6, p95 20, p99 33.4, max 100.

- **Harbor:** pass 2's five-tap wet reflections cost nothing measurable.
- **Redstone:** the ~9% is pass 1 and 3 scenery (rock variety, bake, haze). At ~2 ms per frame, that is headroom only.
  Both builds miss the 100 ms max-frame gate in the uncapped lane, with random single frames of 180-214 ms. The game
  spends only 3-8 ms of CPU on those frames and compiles no shaders during them. This is the uncapped stress limitation
  already recorded in `RYKER-RALLY.md` (150 / 113 ms then), not a regression.
- **Redstone lap 2** is left out: the page profile keeps 120,000 rows, and ~500 fps passes that during lap 2.
- **Redstone at normal display cadence (head, both laps)** is a locked 60.0 fps: worst 1% 16.8 ms, max 16.8 ms, zero
  frames over 33 ms. This closes the Ridge and Redstone re-run owed since `RACE-PREMIUM.md`.

Not measured in this A/B: Express dusk-rain (same wet-reflection and grime paths as Harbor, which showed no cost),
Ridge night (pass 1 blue hour) and phone targets. Run them next if a route ever feels slower.

## Reproducing the live checks

Dev server (`.claude/launch.json` → `tour-dev`, port 5186), `localStorage['slingmods-race-films']='off'`, URL
`/?scene=express&route=<express|ridge>&visual=2026&mode=race&look=dusk-rain|lighting=night&quality=high&test=1&profile=1&clock=controlled`
(Rally: `scene=rally&route=rally&visual=ryker&look=day`). Drive with `scripts/story-parity-driver.ts`
(`EvidenceDriver`, `toDevice`) through `__EXPRESS.setDeviceSample` / `normalFrame`, exactly as Codex's `audit.mjs`.
The race scene is reachable by patching three's `Object3D.prototype.onBeforeRender` for one frame and collecting the
`scene` argument. Pixel A/B: draw the WebGL canvas into a 2D canvas in the same task as `normalFrame`.

## Pass 4 results — finishing, shading only (2026-12-08, local, not pushed)

Scope agreed with the owner: make the four race routes look better with **zero added draw calls and zero added
triangles**. Only how existing pixels are shaded changed (shaders, a procedural sky, fog, colour). Objects (ground cover,
barriers, rocks) are left for a later pass; ideas for it are listed at the end. Evidence in `graphics-pass4-evidence/`:
before (`now-20261208`) on the left, after (`p4-final3`) on the right, all 11 frames, plus tight crops of the speed blur
and the puddle edges. Same tool and settings as passes 1-3 (`capture-looks.mjs`, High, 1600×900, controlled clock).

What changed:

1. **Speed blur reads as a smear, not copies** (`render-pipeline.ts`). The composite's ten radial taps sat at fixed
   steps, so trees and palms at the frame edge split into stepped ghosts. Each pixel now slides its taps back by an
   interleaved-gradient-noise fraction of one step: same ten taps, same reach, same strength curve (still 0 under
   reduced motion). [Ridge](graphics-pass4-evidence/crop-speed-blur-ridge.jpg), [palm](graphics-pass4-evidence/crop-speed-blur-express.jpg)
2. **Puddle shorelines are anti-aliased** (`race-asphalt.ts`). The suspected cause (the `puddleTile*.06` sample
   magnifying the KTX2 mask) was not it: the mask is 2048 px over 22 m (~1 cm texels) and that 1.3 m sample is
   minified, not magnified. Measured on the mask: the `.56-.72` shoreline step is ~10 cm wide, set mostly by the 1.3 m
   fray sample (field gradient 1.4/m against 0.5/m for the other three samples), so beyond ~12 m from the camera it is
   narrower than a pixel and aliases into stair steps. Now the fray sample fades with the pixel's ground footprint, and
   the step widens to the field's own screen-space change (`fwidth`) about the same `.64` centre, so placement and
   coverage do not move (tested). [Express](graphics-pass4-evidence/crop-puddles-express.jpg), [Harbor](graphics-pass4-evidence/crop-puddles-harbor.jpg)
3. **Smoky Ridge sky** (`ridge/presentation.ts`). Procedural 1536×768 half-float sky (1024×512 on Low/Medium): hazy
   blue overhead, pale and warm towards the low sun, scattered cumulus on a flat deck (sunlit edges, grey-violet cores,
   a silver rim near the sun) thinning into the horizon haze. Still a texture on `scene.background`, sun direction
   unchanged. **The lighting probe is still built from the pass-1 cloud-free sky, bit for bit (tested)**, so the pass-1
   balance (sun 3.3, fill 0.6, exposure 1.08) is unchanged by construction. Blue hour keeps its gradient and only gains
   thin cloud bands a shade darker than the sky behind them (tested: never brighter).
4. **Harbor haze** (`time-of-day.ts`, `harbor-lighting.ts`). After rain: the haze now takes its sky's horizon colour
   (`#9ba2a7`, measured from the HDR; was a brighter blue `#aebcc8`) and starts close (40–560 m on three's smoothstep
   fog): under 4% at 100 m, about half at 300 m. Far blocks recede and the land edge softens into the sky. Golden hour
   and the base day rig start their haze nearer too, more gently (120–950 m, 140–1000 m); **those two looks have no
   capture slot and were not checked visually**. Dusk and night looks are untouched (Express's default dusk keeps its
   haze); Redstone still re-applies its canyon haze after the shared rig.
5. **Smoky Ridge road and shoulder** (`ridge/presentation.ts`, `ridge/forest.ts`). Road: tyre-polished wheel tracks
   (darker, smoother), broad tone drift, rectangular repairs, sealed transverse cracks (anti-aliased), and gravel dust
   fraying the last half metre. Edge lines and dashes take the aggregate's grain from the asphalt map and wear through to
   it in patches (they now have their own shader instead of the generic concrete finish). Shoulder: the brown scan is
   pulled to a light grey-buff crushed stone in the same tone as the edge dust and gives way to the forest floor along an
   irregular, soft line. At blue hour gravel and dust are held darker so the tuned night does not brighten (frame mean
   35.0/35.8 before, 35.2/35.6 after). Ground light (baked shade, headlight pools) still chains on (tested).
6. **Harbor lawn** (`surface-materials.ts`, race turf only). The scan is neon (blue channel 6% of green): race turf keeps
   68% of its chroma with a 15% lift for its dark albedo, the pass-3 patches are domain-warped and gentler, and 1.4 m
   mowing stripes, lighter or darker with the viewing side, give lines that converge with the road instead of flat
   bands (they fade out where the view runs along x, by design). Showroom and workbench grass unchanged (tested).
7. **Redstone** (`rally/presentation.ts`, `rally/vegetation.ts`). Foliage, the clearest win: per-plant tint, lifted
   albedo, warmer sunlit leaves, green-yellow light through the leaves when the camera looks towards the sun and a little
   sky in the shade, so pines and broadleaf trees no longer read as near-black cut-outs. Road: darker, smoother ruts, a
   pale graded berm inside each edge with a darker foot, and a verge that starts as the road's dirt and ends as the bank's
   earth along irregular lines. Sandstone: warped beds with bedding lines, varnish streaks, dusty tops, darker lower walls
   and a pale caprock rim, warmer sun and cooler fill; far mesas switch to ~12 m beds. **Partly done:** the buttes still
   read as stacked shapes (the rings are geometry) and the far mesas stay mostly flat under the pass-1 canyon haze.
8. **Foliage variation** (`ridge/forest.ts`; Redstone in item 7). Every Ridge plant (near trees, far tree cards, ground
   cover) takes its own shade from its placement: yellow-green to blue-green, ±13% value, about one in sixteen turning
   early, mean unchanged (tested). Near and far LODs share the hash. Sunlit leaves are warmed slightly by day; blue
   hour leaves are left as tuned.

Renderer census, baseline `now-20261208` against final `p4-final3` (main scene, max over the census window):

| Slot, frame | Draw calls | Triangles | Frame mean luminance |
|---|---|---|---|
| express-dusk-rain 900 | 497 / 497 | 1,185,441 / 1,185,441 | 84.7 / 84.7 |
| express-dusk-rain 1800 | 354 / 354 | 1,214,940 / 1,214,940 | 79.8 / 79.8 |
| harbor-after-rain 900 | 336 / 336 | 2,950,369 / 2,950,369 | 89.8 / 90.3 |
| harbor-after-rain 1800 | 473 / 473 | 2,997,973 / 2,997,973 | 122.9 / 124.0 |
| ridge-day 900 | 316 / 316 | 1,939,113 / 1,939,113 | 86.2 / 87.6 |
| ridge-day 1800 | 301 / 301 | 2,137,138 / 2,137,138 | 84.5 / 85.6 |
| ridge-night 900 | 316 / 316 | 1,939,239 / 1,939,239 | 35.0 / 35.2 |
| ridge-night 1800 | 301 / 301 | 2,137,264 / 2,137,264 | 35.8 / 35.6 |
| rally-day 900 | 141 / 141 | 3,412,247 / 3,412,247 | 102.0 / 103.4 |
| rally-day 2520 | 142 / 142 | 3,377,287 / 3,377,287 | 89.8 / 91.6 |
| rally-day 4320 | 144 / 144 | 3,571,725 / 3,571,725 | 114.3 / 116.1 |

Every slot and frame: identical draw calls and triangles.

Added cost (shader arithmetic, measured by census only): wet road two `fwidth` and a wider smoothstep; Ridge road ~6
value-noise evaluations and three `fwidth`; Ridge paint one texture fetch; forest floor two noise evaluations; turf two
noise and a `normalize`; sandstone ~5 noise; Redstone verge two fetches (dirt, soil); foliage a vertex hash; composite
one hash per blurred pixel. New GPU memory: the Ridge sky, +8.4 MB on High/Ultra (9.4 MB half-float, was 1.0 MB) and
+3.1 MB on Low/Medium; nothing else. Ridge sky bake ~130 ms of CPU at load. No new meshes, lights, passes or URL params.

**Performance: census only; sustained A/B owed on a quiet PC.** The owner was editing video on this machine, so no
sustained or uncapped run was made. Before pushing, repeat the quiet-PC A/B (Harbor dusk-rain, Ridge day, Redstone,
plus Ridge night) against `1aa9dd3`.

Captures used: `p4-a`, `p4-b`, `p4-d`, `p4-final2` and `p4-final3` completed (`p4-final2` is superseded by `p4-final3`
after a last sandstone tweak); `p4-c` and `p4-final` aborted early, both caused by local tooling (a hung CPU shader check
and a dev-server reload). GLSL was also compiled on CPU-only SwiftShader before the GPU captures. Tests:
`tests/graphics-pass4.test.ts` (8); full suite 580/580.

Pass-2 ideas noticed (objects, not built): grass tufts and clumps on the Harbor field and the Ridge forest floor (the
floor still reads as bare dirt from road height); gravel scatter and small stones along the Ridge shoulder; new Redstone
butte meshes with ledges and talus (the barrel rings are in `scripts/build-rally-scenery.py`); berm stones along the
Redstone edge; jersey-barrier detail on Harbor; facade detail on the Express warehouses (plain boxes); and a richer
Express dusk sky (the dusk HDR is a flat wash, an asset choice outside this pass).

**Lead review (same day, before any push).** Checked independently: `tsc --noEmit` clean and 580/580 tests on a fresh
run; the census above re-read from both `summary.json` files (calls, triangles and pass count identical on all 11
frames); no new mesh, light, material, texture or render pass in the diff (five new shader patches on existing
materials, net three extra texture fetches). `p4-final3` was captured one commit before `88c27e4` with the Redstone
files uncommitted, so Redstone was captured again at the committed code (`review-p4`): frame means and contrast match
`p4-final3` to the last digit. The two unseen looks now have opt-in capture slots (`harbor-day`, `harbor-golden-hour`,
`express-day`; named explicitly, never part of the default set) and were viewed: the haze sits at the horizon, the
mid-ground is not greyed, and there is no colour band where land meets sky. Honest size of each change at full frame:
clear on the Ridge sky, the Ridge shoulder and road, and Redstone foliage and ruts; modest on the Harbor lawn and haze;
slight on the speed blur and puddle edges (visible in the 2x crops, easy to miss at speed). Still owed: the owner's eye
on the before/after, and the quiet-PC speed A/B on High and Ultra (the owner plays on Ultra, which has no dynamic
resolution).

## Pass 5 results — Harbor set dressing (2026-12-08, local, not pushed)

Scope from the lead: objects for the Harbor district only, so it reads as a built, planted waterfront at road height;
where the same kit shows on Express (warehouses, palms, verge) it is improved there too. Budget over pass 4: High +12
draws and +150,000 triangles, Ultra +16 and +250,000, at most 48 MB of new GPU texture memory. Evidence in
`graphics-pass5-evidence/`: before on the left (pass 4: `p4-final3`, `review-p4`, and `p5-base-night` for the night
look), after (`p5-final`) on the right, all 12 frames, plus six crops. Same tool and settings (`capture-looks.mjs`,
High, 1600×900, controlled clock); Ultra census from `p5-base-ultra` against `p5-final-ultra`.

What changed (one commit each):

1. **Capture tool** (`9732b99`). A `QUALITY` env option (default `high`, recorded in the summary) and an opt-in
   `harbor-night` slot, never in the default set.
2. **Jersey barriers** (`b014b16`, `harbor-barriers.ts`). The 248 Harbor barrier boxes inside the kerb mesh are rebuilt
   as a jersey profile (toe, slope, face, chamfered top, 42 triangles each) in the same draw; collision boxes untouched.
   The toe is the full box width; the faces sit up to 5 cm inside it and the top chamfer 8 cm (tested). Shader detail on
   a clone of the concrete: drain slots and lifting notches on the road face, stencilled numbers (H-04 to H-48), a joint
   groove, scuffs and tyre marks low on the road side. The four decorative `barrierseam` overlays are retired (-4 draws).
   [crop](graphics-pass5-evidence/crop-barriers-ground-cover.jpg)
3. **Ground cover** (`b7794d0`, `harbor-ground-cover.ts`). One instanced draw of crossed alpha-tested cards
   (alpha-to-coverage, never blended, no shadow casting) from a procedural 1024×768 canvas atlas (eight grasses, three
   shrubs, a hedge face; no new file). The lawn is read top-down from the scene itself (turf vs paving, road, roofs,
   water), so nothing grows on paving or under buildings. Thickest at the barrier feet (4.2 per m²), along paving and
   kerb edges, and in rings round palm beds; clumps thin out with distance from the road. Sway in the vertex shader
   (stops under reduced motion) and a range fade (tested). Express: the same plants behind its rails, kept off the
   quay apron and the warehouse yards (the lawn zone mirrors its land shader).
4. **Horizon and massing** (`20ceefd`, `harbor-massing.ts`). Three more instanced draws: clipped hedge runs a few
   metres behind the barriers on straights only (corners keep their sightlines), shrub groups at edges and run ends, and
   eucalyptus groves 85 m and more from the road and clear of buildings, from the existing P11 imposter, lit with an
   up-facing normal so every look shades them like the ground (no glow at night). New in the live build allowlist and
   drive preload: `assets/p11/ridge-trees/eucalyptus-imposter-baseColor.ktx2` (137,641 bytes; already in the repo).
   [crop](graphics-pass5-evidence/crop-horizon-massing.jpg), [golden hour](graphics-pass5-evidence/crop-golden-tree-line.jpg)
5. **Buildings** (`438de5f`, `harbor-buildings.ts`). Merged into the kit warehouse's own aluminium, powder-coat and glass
   primitives before instancing (Harbor and Express, no new draws, ~800 triangles a warehouse, within 25 cm of its
   walls): corrugated roller doors with frames, a clerestory band, a fascia, downpipes, a louvre. Facade shading on the
   kit concrete by module tag: panel joints, a tone per panel, a damp plinth, rain streaks, window grids on the far-bank
   blocks. At dusk and night some panes glow softly in office groups, under the bloom threshold (the first try lit
   whole glass walls white at Express dusk; dimmed and grouped, `p5-d`). No brands.
   [crop](graphics-pass5-evidence/crop-warehouse-detail.jpg), [dusk](graphics-pass5-evidence/crop-dusk-windows.jpg)
6. **Grounding** (`83bb824`). The set dressing hands its casters to the existing `ground-light.ts` (as Ridge and
   Redstone use it): contact shade along each barrier, building, palm, planter, hedge and shrub shade, all within 60 m
   of the road. Neither route had a bake before: Harbor had no ground light at all, Express had the patch but no
   casters, so no bake. Side effect by the ground light's own rule: Harbor Night now gets headlight pools on the road
   like the other routes' sunless looks. [night](graphics-pass5-evidence/crop-night.jpg)
7. **Gymkhana Lot fix** (`fa7b94f`). Found while checking drivable areas: up to three Express shrub groups could stand
   on the walled Gymkhana Lot pad (`?gymkhana=1`), solid-looking with no collider. Express planting now skips the lot
   and 3 m round its walls (tested for all four plant kinds). Harbor's barrier line has no gap wider than 0.6 m along the
   whole 1,231 m on either side (checked against the route colliders), so its planted lawn is out of reach. **Wrong, see
   "Pass 5b results": the check was too coarse; the line has 38 gaps over 2.2 m on curve outsides.**

Renderer census (main scene, max over the census window). Before = pass 4 as above; after = `p5-final`
(`83bb824`) and `p5-final-ultra`:

| Slot, frame (preset) | Draw calls before / after (delta) | Triangles before / after (delta) |
|---|---|---|
| express-dusk-rain 900 (High) | 497 / 501 (+4) | 1,185,441 / 1,203,969 (+18,528) |
| express-dusk-rain 1800 (High) | 354 / 358 (+4) | 1,214,940 / 1,232,202 (+17,262) |
| harbor-after-rain 900 (High) | 336 / 336 (+0) | 2,950,369 / 2,973,601 (+23,232) |
| harbor-after-rain 1800 (High) | 473 / 473 (+0) | 2,997,973 / 3,016,257 (+18,284) |
| harbor-day 900 (High) | 332 / 332 (+0) | 2,937,693 / 2,960,925 (+23,232) |
| harbor-day 1800 (High) | 470 / 470 (+0) | 2,986,665 / 3,004,949 (+18,284) |
| harbor-golden-hour 900 (High) | 335 / 335 (+0) | 2,950,049 / 2,973,281 (+23,232) |
| harbor-golden-hour 1800 (High) | 488 / 488 (+0) | 3,155,918 / 3,174,202 (+18,284) |
| express-day 900 (High) | 495 / 499 (+4) | 1,184,993 / 1,203,521 (+18,528) |
| express-day 1800 (High) | 336 / 340 (+4) | 1,056,227 / 1,073,489 (+17,262) |
| harbor-night 900 (High) | 345 / 345 (+0) | 2,972,537 / 2,995,769 (+23,232) |
| harbor-night 1800 (High) | 444 / 444 (+0) | 2,966,717 / 2,985,001 (+18,284) |
| express-dusk-rain 900 (Ultra) | 497 / 501 (+4) | 1,185,441 / 1,210,975 (+25,534) |
| express-dusk-rain 1800 (Ultra) | 354 / 358 (+4) | 1,214,940 / 1,245,816 (+30,876) |
| harbor-after-rain 900 (Ultra) | 336 / 336 (+0) | 2,950,369 / 2,987,901 (+37,532) |
| harbor-after-rain 1800 (Ultra) | 473 / 473 (+0) | 2,997,973 / 3,031,183 (+33,210) |

Against the budget: **High** worst case +4 draws (of +12) and +23,232 triangles (of +150,000); **Ultra** +4 draws (of
+16) and +37,532 triangles (of +250,000). Harbor nets 0 draws because the four retired seam overlays pay for the four
plant draws; Express gains the four. Render passes unchanged on every frame (6); the plants are not on the wet
reflection layer and cast no shadows. The barrier triangles (+32 a barrier) also reach the sun shadow pass through the
existing kerb draw. `fa7b94f` came after the census; it removes at most three shrub groups (six triangles each) far
from the Express camera.

New GPU texture memory (one route loaded at a time), High/Ultra: ground-light bake 2048² RGBA8 with mips 22.4 MB
(Low/Medium 1024², 5.6 MB), plant atlas 4.2 MB, barrier stencils 0.7 MB (Harbor only), eucalyptus imposter
2048×1024 KTX2 2.8 MB if transcoded to BC7 (11.2 MB if a GPU falls back to RGBA8). **Total about 30 MB (38.5 MB
worst case) of the 48 MB.** The bake is ~0.3 m a texel on Harbor and ~0.6 m on Express at 2048 (estimated from the
route extent).

Presets (share of instances drawn, range): ground cover Low none, Medium 35% to 42 m, High 65% to 68 m, Ultra all to
92 m; hedges and shrubs Low none, Medium 60% to 110 m, High 85% to 160 m, Ultra all to 220 m; groves Low none, Medium
60% to 700 m, High all to 950 m, Ultra all to 1,300 m. Barriers, buildings and grounding are the same on every preset
(Low/Medium bake at 1024).

Tests: `tests/graphics-pass5.test.ts` (10); full suite 590/590 and `tsc --noEmit` clean at `fa7b94f`. The demo build
(`scripts/build-demo.mjs`, at `83bb824`) ships the imposter and lists it in its output manifest. Shaders were also
compiled on CPU-only SwiftShader before the GPU captures (caught a reserved GLSL word). Captures: `p5-base-ultra`,
`p5-base-night` (baselines), `p5-a`, `p5-b`, `p5-c`, `p5-d`, `p5-final`, `p5-final-ultra`, all complete. The Express
dusk 404 in the capture log predates this pass (also in `p4-final3`).

Not verified: Medium and Low (unit-tested only); sway and its reduced-motion stop (unit-tested, not seen moving); the
Gymkhana Lot in a capture (no slot); the bake's load time; the KTX2 transcode target on the owner's GPU; frame time.
**Performance: census only; the quiet-PC A/B (High and Ultra, Harbor and Express) is owed.**

Still weak on Harbor: shrub domes read as dark round balls at 30-60 m in the after-rain look; every grove tree is the
same eucalyptus imposter, so the far tree line is a little regular and flat against a low sun; the warehouse fronts are
still the kit facade, and on Express the new clerestory band runs into the existing blue window strip; no clustered
palms (the kit palms are placed by the showcase builder; clusters need a placement hook there) and no low berm (groves
took that role); the lawn between the fringes is still a flat plane.

Ideas for later passes (not started, as briefed). Smoky Ridge: reuse the plant field and atlas for ferns, tufts and leaf
litter on the forest floor and along the new gravel shoulder; gravel scatter and small stones on the shoulder; guardrail
posts and reflectors by the barrier-shader approach; a far ridge-line card ring at the horizon. Redstone: new butte
meshes with ledges and talus (`scripts/build-rally-scenery.py`); berm stones along the graded edge; sparse dry grass and
saltbush from the same plant field; scattered rocks with ground-light contact shade.

**Lead review of pass 5 (same day).** Checked independently at `d1c8a0a`: `tsc --noEmit` clean and 590/590 tests on a
fresh run; the census re-read from `p5-final` and `p5-final-ultra` against `p4-final3`, `review-p4` and `p5-base-ultra`
(High: +0 draws on Harbor, +4 on Express, at most +23,232 triangles; Ultra at most +37,532; six passes on every frame);
nothing under simulation, course, career, rally, ridge, game, signature or showroom changed, and routes and colliders
are only read. One scope note: `dressKitBuildings` runs in `showcase.ts`, which the developer workbench also loads, so
the warehouse detail appears there too. Honest size at full frame: clear on the barriers and on the horizon (the golden
hour and night silhouettes read well); modest on the warehouses and the ground shade; the new vegetation is the weak
part. The nearest grove trees are far-distance imposters shown large, so by day they read as pale, blocky cut-outs;
shrub domes read as dark balls; the grass is sparse and paler than the lawn. Only about 15% of the triangle budget is
used, so the next step is a vegetation refinement inside the same budget. Still owed: Low and Medium seen in a capture,
and the quiet-PC speed A/B.

## Pass 5b results — Harbor vegetation (2026-12-08, local, not pushed)

Scope from the lead's pass-5 review: the vegetation was the weak part (blocky near grove trees, shrubs as dark balls,
sparse pale grass, no palm clusters) plus the Express clerestory collision; same budget, measured from the pass-4
baselines. Evidence in `graphics-pass5-evidence/`, files prefixed `p5b-`: before (`p5-final`) on the left, after
(`p5b-final`) on the right, all 12 frames, six crops, and one sheet of the four presets on Harbor after rain.

What changed (one commit each):

1. **Capture tool** (`d9020ff`). A console load error now names its path. The one 404 every run logged on its first
   slot (Express dusk in the default set, since pass 4 at least) is `/favicon.ico`, the browser's own request: not a game
   asset.
2. **Warehouse clerestory** (`fc384e6`). The pass-5 glazing band sat over the kit's own row of high windows and merged
   them into one long blue strip on Express. Removed (24 triangles a warehouse); doors, fascia, downpipes and louvre stay.
   [crop](graphics-pass5-evidence/p5b-crop-express-warehouse.jpg)
3. **Grass and shrubs** (`88554f2`). The pale, yellow-grey look was mostly sky sheen: at the driver's grazing angle the
   cards kept all their sky reflection and sun glint, which the turf shader cuts. Plants now cut them the same way;
   blade colours follow the lawn's own hue with fewer dry blades. The fringe at the barrier feet and paving edges is
   denser (up to 8 tufts a square metre, was 5) and about 40% taller; low, wide tufts break up the open lawn (a third of
   the square metres near the road, a tenth far out) and the planted band widens to 50 m. Shrubs: new leafy tiles
   (sprays of pointed leaves in a lobed, gappy outline, darker low and inside, in clusters of light and shade) on cards
   whose normals round off from the middle, so they shade as volumes. Same draws.
   [crop](graphics-pass5-evidence/p5b-crop-grass-shrubs.jpg)
4. **Grove trees** (`bb2553a`, `harbor-trees.ts`). The way the Ridge forest switches LODs: on High the P11 eucalyptus
   LOD1 mesh (3,000 triangles) within 170 m of the camera, LOD2 (600) to 260 m, the imposter beyond (Ultra 220 / 320 m;
   Medium LOD2 to 150 m; Low none). Bark and leaves share one draw per LOD (+2 draws; the bark is shaded procedurally, so
   no bark texture). Mesh trees are culled to the view frustum on the CPU and the buffers rebuild only after the camera
   moves 1.5 m or turns about 2 degrees. Two findings on the way: from road height the driver sees leaf undersides, and
   three's two-sided normal flip turned those to face the ground, so near crowns went near-black (leaves now keep their
   authored normal on both faces); and the imposter's baked colour is olive and it is lit flat from above, which is why
   it read pale and yellow (darkened and moved to green, measured against the meshes and the palms by day). Tried and
   dropped: LOD1 straight to the imposter at 150 m (the imposter still read as a lobed cut-out against a low sun at
   150-230 m), and the imposter normal atlas (its normals point almost straight up, so it would add no volume).
   [day](graphics-pass5-evidence/p5b-crop-trees-day.jpg), [golden hour](graphics-pass5-evidence/p5b-crop-trees-golden.jpg),
   [far bank](graphics-pass5-evidence/p5b-crop-far-bank.jpg)
5. **Palm clusters and Low** (`5d0d7fc`). About two in three of Harbor's 49 near-road palms (12-45 m out) get one or two
   companions 2.6-3.8 m away at 72-95% of their size. The hook is small and in the set dressing: companions are appended
   to the parent cell's existing palm instances (every LOD and piece, no new draw), before the grass rings and the baked
   shade read the palm positions. On lawn only, never nearer the road than the parent, never within 12.3 m of the centre
   line, at least 2.2 m from any palm (tested). The load-time preset now reaches the set dressing: Low plants no
   companions (a later switch to Low hides them by count) and no longer bakes shade for the hedges and shrubs it does not
   draw (a pass-5 bug). Express palms are placed by Express's own presentation and were left alone.

Renderer census (main scene, max over the census window). Before = pass 4 (`p4-final3`, `review-p4`, `p5-base-night`,
`p5-base-ultra`); after = `p5b-final` and `p5b-final-ultra`, captured on the final code except the Low-only changes of
`5d0d7fc` (they do not touch High or Ultra):

| Slot, frame (preset) | Draw calls before / after (delta) | Triangles before / after (delta) | Pass 5 delta |
|---|---|---|---|
| express-dusk-rain 900 (High) | 497 / 503 (+6) | 1,185,441 / 1,239,329 (+53,888) | +18,528 |
| express-dusk-rain 1800 (High) | 354 / 359 (+5) | 1,214,940 / 1,252,130 (+37,190) | +17,262 |
| harbor-after-rain 900 (High) | 336 / 338 (+2) | 2,950,369 / 3,009,081 (+58,712) | +23,232 |
| harbor-after-rain 1800 (High) | 473 / 475 (+2) | 2,997,973 / 3,078,615 (+80,642) | +18,284 |
| harbor-day 900 (High) | 332 / 334 (+2) | 2,937,693 / 2,996,405 (+58,712) | +23,232 |
| harbor-day 1800 (High) | 470 / 472 (+2) | 2,986,665 / 3,067,307 (+80,642) | +18,284 |
| harbor-golden-hour 900 (High) | 335 / 337 (+2) | 2,950,049 / 3,008,761 (+58,712) | +23,232 |
| harbor-golden-hour 1800 (High) | 488 / 490 (+2) | 3,155,918 / 3,236,560 (+80,642) | +18,284 |
| express-day 900 (High) | 495 / 501 (+6) | 1,184,993 / 1,238,881 (+53,888) | +18,528 |
| express-day 1800 (High) | 336 / 341 (+5) | 1,056,227 / 1,093,417 (+37,190) | +17,262 |
| harbor-night 900 (High) | 345 / 347 (+2) | 2,972,537 / 3,029,457 (+56,920) | +23,232 |
| harbor-night 1800 (High) | 444 / 446 (+2) | 2,966,717 / 3,047,359 (+80,642) | +18,284 |
| express-dusk-rain 900 (Ultra) | 497 / 503 (+6) | 1,185,441 / 1,272,323 (+86,882) | +25,534 |
| express-dusk-rain 1800 (Ultra) | 354 / 359 (+5) | 1,214,940 / 1,292,322 (+77,382) | +30,876 |
| harbor-after-rain 900 (Ultra) | 336 / 338 (+2) | 2,950,369 / 3,062,681 (+112,312) | +37,532 |
| harbor-after-rain 1800 (Ultra) | 473 / 475 (+2) | 2,997,973 / 3,142,287 (+144,314) | +33,210 |

Against the budget: **High** worst +6 draws (of +12) and +80,642 triangles (of +150,000); **Ultra** +6 draws (of +16)
and +144,314 triangles (of +250,000). Render passes unchanged (6) on every frame. Lower presets, Harbor after rain:
Medium 336 / 474 draws and 2,981,523 / 3,026,753 triangles; Low (`p5b-low2`, after the Low fix) 341 / 469 and
2,941,076 / 2,968,373, with no grass, hedges, shrubs, trees or palm companions in the frame
([sheet](graphics-pass5-evidence/p5b-presets-low-medium-high-ultra.jpg)).

New GPU texture memory over pass 4, High/Ultra, with compressed textures: ground-light bake 22.4 MB, plant atlas 4.2 MB,
barrier stencils 0.7 MB, eucalyptus imposter 2.8 MB, eucalyptus leaves (2048 px) 5.6 MB: **about 36 MB of the 48 MB**.
On a GPU with no compressed format at all the two KTX2 files would take 11.2 and 22.4 MB (61 MB in all). New runtime
files: `runtime-scenery/ridge-trees/eucalyptus-lod1.glb` (261,092 bytes) and `-lod2.glb` (54,664), geometry-only
derivatives from `scripts/build-runtime-scenery.mjs`, and `p11/ridge-trees/eucalyptus-leaves-baseColor.half.ktx2`
(763,962), the 4096 px original with its top mip dropped by `scripts/game-feel/ktx2-half.py`'s `half()` (lower mips
bit-identical; the original stays unshipped). All three are allowlisted, preloaded for Harbor and Express, and in the
demo build's manifest; about 1.1 MB more download.

**Correction to pass 5: Harbor's lawn is probably reachable.** The pass-5 check sampled the barrier line too coarsely.
Measured end to end between collision boxes, the line has 38 gaps over 2.2 m (up to 3.1 m) on the outsides of curves,
where the 9.93 m spacing opens out, and the physics ground spans 620 by 720 m. A car that runs wide can probably drive
through onto the lawn, where nothing planted collides: the kit palms (since before pass 5), and the pass-5 hedges,
shrubs and groves and the pass-5b palm companions. Not fixed: colliders are outside this pass. Options for the lead:
(A) fill the gaps with collision boxes (a physics and course change); (B) keep solid-looking plants off the lawn near
the gaps (cosmetic only: once through, the whole lawn is open); (C) accept. Express's rails and the Gymkhana Lot are
unaffected.

Tests: `tests/graphics-pass5.test.ts` now has 15 (five new for 5b; the all-lawn plant-count bound raised deliberately
to 90,000); `tests/runtime-scenery.test.ts` counts 31 derivatives (was 29). Full suite 595/595 and `tsc --noEmit` clean
at `5d0d7fc`; each commit's staged state passed tsc and its targeted tests. Shaders compiled on CPU-only SwiftShader
first. Captures: `p5b-a`, `p5b-b`, `p5b-c`,
`p5b-d` (iterations), `p5b-final`, `p5b-final-ultra`, `p5b-low`, `p5b-medium`, `p5b-low2`; all complete; the only error
in any of them is the first slot's favicon.

Not verified: LOD switches and tree sway in motion (stills only: hard switches like the Ridge forest, popping not
seen); a mid-session switch to or from Low; Medium beyond one slot; frame time. **Performance: census only; the
quiet-PC A/B (High and Ultra, Harbor and Express) is owed.**

Still weak: LOD2 trees (170-260 m on High) are sparse clumps and the imposters beyond still read as flat cut-outs up
close, softened by haze; eucalyptus crowns are open by nature and may read thin; the hedge faces are unchanged; shrubs
are better but a little uniform; trees cast no shadow (outside the sun map's reach, and baking them would widen the
bake and soften the barrier contact strips).

**Lead review of pass 5b (same day).** Checked independently at `0ae73c0`: `tsc --noEmit` clean and 595/595 tests on a
fresh run; the census re-read from `p5b-final`, `p5b-final-ultra`, `p5b-low2` and `p5b-medium` (High at most +6 draws
and +80,642 triangles over the pass-4 frames, Ultra +144,314, six passes on every frame, Low without plants); nothing
under simulation, course, career, rally, ridge, game, signature or showroom changed. `p5b-final` was captured before the
Low-preset fixes were written, so `harbor-after-rain` was captured again at the committed code (`review-p5b`, clean
tree): draw calls, triangles, frame mean, contrast and entropy all match `p5b-final` exactly. The barrier-gap finding is
confirmed by a separate measurement of `route.json`: 248 barrier boxes, 9.33 m long, median gap 0.60 m, 38 gaps over
2.2 m (33 on one side, 5 on the other), largest 3.14 m. Those openings predate passes 4 and 5. Honest size at full
frame: the groves now read as trees and the palm clusters give the roadside scale (clear); grass and shrubs belong to
the lawn in every look (clear against pass 5). Still weak: grass cards within about 10 m of the camera look coarse, and
the far imposters are flat where haze does not cover them. Still owed: the owner's decision on the barrier gaps, and
the quiet-PC speed A/B.

## Pass 6 results — Smoky Ridge set dressing (2026-12-08, local, not pushed)

Scope from the lead: Ridge should read as a wooded mountain road at road height, not a road across bare dirt; plus one
carry-over, coarse Harbor grass within about 10 m of the camera. Evidence in `graphics-pass6-evidence/`: before
(`p4-final3`; `p5b-final` for the Harbor grass) on the left, after (`p6-final`) on the right, all four Ridge frames,
five crops, the four presets on Ridge day, and the Harbor grass atlas mips.

What changed (one commit each):

1. **Harbor grass up close** (`822c559`). Tested the three suspects. Tile resolution: not it (a near tuft is minified
   3-5x, never magnified). Mips and alpha coverage: part of it; the browser's mips averaged blade colour with the black
   of empty texels (a dark fringe that swallowed each tuft one level down) and averaged alpha fell under the alpha test,
   so thin blades vanished or fused. The atlas now builds its own chain (`cardAtlasMips`): empty texels take the nearest
   blade colour, colour averages in linear light, and each level's alpha is rescaled per tile to keep level 0's share of
   texels passing the test. Tile shape: the larger part; each tuft grew from a wide, dense, upright base, so two crossed
   cards read as a dark rectangle. Blades now fan out of a narrow root. Same draws, triangles and memory.
   [crop](graphics-pass6-evidence/crop-harbor-near-grass.jpg), [mips](graphics-pass6-evidence/harbor-grass-atlas-mips.jpg)
2. **Understory, litter, stones, outcrops** (`466285a`, `src/ridge/dressing.ts`). The Harbor plant system with the
   existing P11 ground-cover cards: grass growing into the gravel, a dense fringe where the gravel meets the floor and at
   the rail feet, then ferns, grasses, sage, brush and a few wildflowers in drifts out to 58 m (the physical bank ends at
   60 m), thickest near the road and in rings round trunks; tall brush in place of saplings. Leaf litter and twigs lie
   tilted to the slope; pebbles under 15 cm on the gravel; stones from 14 m. Boulder outcrops (the shipped P11 rock-0)
   on uphill banks 16-30 m out, sunk into the slope, with baked contact shade. Low: none of the plants or stones
   (boulders stay, shorter range); Medium a share at the forest's own cover range; Ultra all, to 110 m. +4 draws.
   [bank](graphics-pass6-evidence/crop-bank.jpg), [open stretch](graphics-pass6-evidence/crop-open-stretch.jpg)
3. **Guardrails** (`6c37cdf`, `src/ridge/guardrails.ts`). All 707 rail colliders are the same 0.26 x 0.28 x 6.5 m box,
   so the visual is authored in that box's unit space and keeps the colliders' own instance matrices: a W-beam on the
   road face, its last 0.5 m set 6 mm toward the road so the overlap laps like a splice (no z-fighting), with a post and
   blockout at each joint. Where a box's road face pointed away, its matrix turns half round its own vertical axis; the
   box is symmetric, so it fills the same volume (tested for all 707). Everything but the post below the beam stays
   inside the boxes. End pieces at the eight run ends fold the beam back in a half round inside the last box (+1 draw):
   a flared terminal would stand 0.6 m past the box, 4.4 m beside the road, with no collider. 54 triangles a rail (was 12).
   [crop](graphics-pass6-evidence/crop-rail-shoulder.jpg)
4. **Delineators** (`b628cc8`, `src/ridge/delineators.ts`). The dark posts (every 12 m, at rail joints) become white
   delineators: same stations and draw, standing 16 cm above the beam, a white retroreflector facing approaching cars,
   a red one behind. The reflectors glow only at night, only in a cone round the camera's view, facing it, falling off
   with distance (about 2.6 straight ahead at 10 m).
5. **Cut banks:** boulders only (item 2). Rock faces would need new meshes; not built.

Renderer census, High against `p4-final3`; Ultra against `p6-base-ultra` (the pass-4 Ridge source captured at Ultra for
this pass, since no Ultra Ridge baseline existed):

| Slot, frame (preset) | Draw calls before / after (delta) | Triangles before / after (delta) | Frame mean before / after |
|---|---|---|---|
| ridge-day 900 (High) | 316 / 321 (+5) | 1,939,113 / 1,998,369 (+59,256) | 87.64 / 86.43 |
| ridge-day 1800 (High) | 301 / 306 (+5) | 2,137,138 / 2,219,404 (+82,266) | 85.63 / 84.69 |
| ridge-night 900 (High) | 316 / 321 (+5) | 1,939,239 / 1,998,495 (+59,256) | 35.23 / 35.11 |
| ridge-night 1800 (High) | 301 / 306 (+5) | 2,137,264 / 2,219,530 (+82,266) | 35.60 / 35.47 |
| ridge-day 900 (Ultra) | 316 / 321 (+5) | 2,358,139 / 2,428,405 (+70,266) | 87.55 / 86.11 |
| ridge-day 1800 (Ultra) | 301 / 306 (+5) | 2,630,508 / 2,737,334 (+106,826) | 85.20 / 84.28 |
| ridge-night 900 (Ultra) | 316 / 321 (+5) | 2,358,265 / 2,428,531 (+70,266) | 35.20 / 35.04 |
| ridge-night 1800 (Ultra) | 301 / 306 (+5) | 2,630,634 / 2,737,460 (+106,826) | 35.32 / 35.24 |

Against the budget: **High** +5 draws (of +12) and +82,266 triangles (of +150,000); **Ultra** +5 (of +16) and
+106,826 (of +250,000). Six render passes on every frame. Blue hour: the frame mean does not rise (it drops 0.08-0.16,
the new plants being darker than the dirt they cover). Of the added triangles about 30,000 are the rails (707 x 42) and
6,000 the delineators; the rest plants, litter, stones and boulders. Lower presets on Ridge day: Medium 320 / 305 draws
and 1,573,445 / 1,750,534 triangles; Low 308 / 303 and 1,320,279 / 1,464,544, with rails, delineators and boulders but no
plants or stones ([sheet](graphics-pass6-evidence/presets-low-medium-high-ultra.jpg)). Harbor after rain: draws and
triangles identical to `p5b-final`.

New GPU texture memory: none measured. Ridge's texture count is 125 on High before and after: the cards and rock
textures are the forest's, shared through the KTX2 cache; rails and delineators are untextured. New instance buffers:
about 114,000 instances (understory 96,945, litter 12,708, stones 4,456, boulders 119), about 8 MB of vertex buffer.
No new files; no demo build needed. Plants carry a ground height and may tilt to a normal, `plantMaterial` takes other
atlases, and planting samples the road by binary search (`sampleRoad` walks the centre line on every call; ~1.5 s of
planting became ~0.12 s), pinned to `sampleRoad` and `ridgeCrossHeight` by a test.

**What a car can reach, measured from the route colliders and support meshes (not driven).** Rail runs: left 450-1788
and 1890-3138, right 1404-1788 and 1890-3138. Inside a run the widest opening between consecutive boxes is 1.15 m (left,
station 1938) and 1.07 m (right, 2844): no car fits. Open stretches: left 0-450, the 1788-1890 overlook and after 3138;
right 0-1404, 1788-1890 and after 3138. The bank is physical support out to 60 m on both sides all the way round, so from
any open stretch a car can drive the verge behind every run. Everything on the verge is reachable and nothing there
collides: the forest trees (15 m and out) and its rocks (13-20 m), as before, and now the pass-6 plants, litter, stones
and boulders. Within 14 m of the centre line pass 6 adds only soft plants, pebbles under 15 cm, and rail, end-piece and
delineator geometry inside the rail boxes (posts below the beam, like the old dark posts). Whether a car can climb the
steeper banks to the boulders was not tested.

Tests: `tests/graphics-pass6.test.ts` (7); full suite 602/602 and `tsc --noEmit` clean at `b628cc8`; each commit's
staged state passed tsc and its targeted tests. Shaders compiled on CPU-only SwiftShader first (one run hung and was
killed at its hard timeout; the rerun passed). Captures: `p6-a`, `p6-b`, `p6-c` (iterations; `p6-c` caught an edit
mid-run and was discarded), `p6-final`, `p6-final-ultra`, `p6-base-ultra`, `p6-low`, `p6-medium`; all complete, the only
error is the first slot's favicon.

Not verified: reflector glow in a frame (in the night captures no delineator sits near the beam axis close enough to
show it; the shader is unit-tested only); wind sway and range fade in motion; frame time. **Performance: census only;
the quiet-PC A/B is owed.**

Still weak: the scenic land past 60 m is still bare orange on uphill views; the dry grass reads as golden haystacks up
close and the ferns are very dark beside it (P11 artwork); litter cards barely show from road height; tall brush stands
in for saplings; boulders but no rock faces.

Ideas for Redstone: the plant system with the P11 dry-grass, sage and brush tiles, sparse, on the canyon floor and the
berm; P11 rocks 2-5 (new geometry-only derivatives) as talus at butte feet and pebbles on the graded edge, solid ones
kept off the stage; marker posts with the delineator reflectors at the bends; new butte meshes with ledges (the open
pass-4 item).

**Lead review of pass 6 (same day).** Checked independently at `da8409e`: `tsc --noEmit` clean and 602/602 tests on a
fresh run; the census re-read from `p6-final`, `p6-final-ultra`, `p6-low` and `p6-medium` (High +5 draws and at most
+82,266 triangles over `p4-final3`; Ultra at most +106,826 over `p6-base-ultra`; six passes on every frame; blue hour
frame mean 35.60 to 35.47 and 35.23 to 35.11); nothing under simulation, course, career, rally, game, signature or
showroom changed, and neither route file changed. `p6-final` was captured before the work was committed, so `ridge-day`
was captured again at the committed code (`review-p6`, clean tree): draw calls, triangles, frame mean, contrast and
entropy all match exactly. The two one-line edits in shared files are a material-kind mapping for the new rail end
pieces and passing the preset through. Honest size at full frame: clear on the guardrails (a real W-beam where grey
boxes stood) and on the forest floor near the road; modest on stones and boulders; slight on leaf litter. Still weak:
the land beyond 60 m is bare on uphill views and the dry grass reads a little like haystacks up close. Still owed: the
owner's decision on the Harbor barrier gaps, and the quiet-PC speed A/B.

## Pass 7 results — Redstone set dressing (2026-12-11, local, not pushed)

Scope from the lead: Redstone should read as a red-rock canyon with real rock forms; the owner's weak spots were rocks
like stacked barrels and flat tan mesas (the bare road edge was shaded in pass 4). Hard lines: the `support` and
`obstacles` that `loadRallyPresentation` hands the physics stay byte-identical, and where a car can touch a butte the
drawn rock matches its collision box within about 0.3 m. Evidence in `graphics-pass7-evidence/`: before (`p4-final3` on
High, `p7-base-ultra` on Ultra) on the left or top, after (`p7-final`, `p7-final-ultra`) on the right or below; all three
frames at both presets, four crops, and the four presets on frame 2520.

What changed (one commit each):

1. **Physics pinned first** (`1252008`). Both arrays come from the placements and the procedural basin, never from mesh
   geometry, but the code lived inside the renderer-bound loader, so the layout (`src/rally/layout.ts`) and the
   broadleaf plan (`planRallyVegetation`) moved out unchanged. Recorded in a browser (CPU-only SwiftShader running the
   real loader) at `5470e7b`, after the move, and again after all of pass 7: support SHA-256 `10f7bc3b…cad6` (198,147
   vertex floats, 393,216 indices) and obstacles `10d59039…b278` (1,769 boxes), identical every time. The test pins
   support exactly and obstacles exactly as Node computes them (Node's V8 differs from the browser's in the last bit of
   some Math results, at most 1.1e-13 m) and, rounded to 10 significant digits, to the browser's record.
2. **Buttes and far mesas** (`ff21ef1`). Measured first: the v2 butte (an ellipse larger than its box) with pass 3's
   width and depth scaling put rock up to 1.2 m (roadside), 4.5 m (quarry scale) and 69 m (far mesas) outside the boxes
   at car height, with invisible walls up to 1.9, 7 and 135 m. The new buttes (`scripts/build-rally-scenery.py`) stand
   on the box outline up to car height (rounded corners, joints a few centimetres deep, a skirt down to the lowest
   ground under them); above that come cap-rock ledges broken along the outline over recessed softer beds, beds dipping
   across the butte, deeper joints and a flat cap. The allowed deviation grows with height, derived from the placements'
   scales. 2,508 to 2,596 triangles each (v2: 2,718); only the height still varies per rock (1 to 1.22). The far mesas
   get their own forms (`redstone-mesas.glb`): their ground climbs up to 22 m across a footprint, so `src/rally/mesas.ts`
   bakes each one at load with its 0.3-unit box-true foot carried onto the triangulated basin under it. Above the foot a
   talus apron climbs inward to buttressed cliffs, two hard beds, a bench, a cap-rock band and a rim, one end stepping
   down. All 27 draw as one mesh (2,340 triangles a form); the sandstone shader reads kit height from `rkLocal` there and
   adds beds for the haze. Ledge undersides shade darker on all sandstone.
   [buttes](graphics-pass7-evidence/crop-buttes.jpg), [mesas](graphics-pass7-evidence/crop-mesas-900.jpg),
   [mesa](graphics-pass7-evidence/crop-mesa-4320.jpg)
3. **Loose rock and canyon floor** (`4229cf2`, `src/rally/dressing.ts`). Talus: 2,506 angular blocks round every
   roadside butte's foot, each sized from its own distance to the box so no part reaches more than 0.28 m past it.
   Scree and berm pebbles: 9,699 stones, all under 15 cm across (largest 0.136 m), a few metres out from the walls and
   along the graded berm. Canyon floor: 13,686 P11 cards (dry grasses, seed heads, sage, brush) 14.5 to 60 m from the
   road, sparse and thinning outwards, 1.5 m clear of every collider, toned sun-bleached; the stage stays clear. Low:
   none of either; Medium about half, to 70 m; High most, to 100-110 m; Ultra all, to 140-150 m. +2 draws.
   [feet and cover](graphics-pass7-evidence/crop-feet-cover.jpg)
4. **Far mesas with form:** item 2.
5. **Marker posts:** skipped. They are already round posts (6.5-9 cm radius, 1.5 m) with orange and white flag panels
   every 22 m on both sides, merged into static draws, and Redstone is a day stage, so reflectors would never light.

Renderer census, High against `p4-final3`; Ultra against `p7-base-ultra` (captured at `5470e7b` before any change; only
two handoff files changed between it and `15039f8`):

| Slot, frame (preset) | Draw calls before / after (delta) | Triangles before / after (delta) | Frame mean before / after |
|---|---|---|---|
| rally-day 900 (High) | 141 / 144 (+3) | 3,412,247 / 3,380,875 (-31,372) | 103.37 / 103.81 |
| rally-day 2520 (High) | 142 / 145 (+3) | 3,377,287 / 3,400,315 (+23,028) | 91.61 / 91.06 |
| rally-day 4320 (High) | 144 / 147 (+3) | 3,571,725 / 3,552,955 (-18,770) | 116.07 / 117.33 |
| rally-day 900 (Ultra) | 143 / 146 (+3) | 3,714,239 / 3,687,187 (-27,052) | 103.39 / 103.79 |
| rally-day 2520 (Ultra) | 143 / 146 (+3) | 3,737,341 / 3,803,079 (+65,738) | 91.76 / 91.21 |
| rally-day 4320 (Ultra) | 144 / 147 (+3) | 3,874,845 / 3,887,203 (+12,358) | 116.23 / 117.46 |

Against the budget: **High** +3 draws (of +12) and at most +23,028 triangles (of +150,000), fewer than before on two
frames; **Ultra** +3 (of +16) and at most +65,738 (of +250,000). Six render passes on every frame. The draws: the
mesas' one mesh (they left the three far batches, which still draw), the loose rock and the cover. Lower presets on
`rally-day`: Medium 144 / 144 / 147 draws and 2.75-3.07 million triangles; Low 134 / 133 / 135 and 2.19-2.45 million,
with the new buttes and mesas but no loose rock or cover (empty fields are hidden, so they cost no draw). No Low or
Medium Redstone capture existed before, so those have no before
([sheet](graphics-pass7-evidence/presets-low-medium-high-ultra.jpg)).

New GPU texture memory: none. Textures stay at 60 on High and 61 on Ultra: the card atlas and the rock map are already
loaded on Redstone and are shared through the KTX2 cache. New buffers about 4.5 MB: the baked mesa mesh (35,667
vertices, 189,540 indices, about 2.6 MB) and 25,891 instances (about 1.9 MB). The butte files got smaller. One new
runtime file, `public/assets/rally/redstone-mesas.glb` (174,472 bytes), in `demo-assets.json` and the preload list; a
demo build shipped it byte-identical (the build was deleted afterwards).

**What a car can reach, measured from the support meshes and colliders (not driven).** The basin is physical support
everywhere (2,300 x 2,200 m) and the route ribbons reach 32 m, so every rock is reachable: 129 roadside buttes (21-30 m
out, scale 0.3-0.9), 130 quarry-scale ones (1.2-3.4) and the 27 far mesas (700-800 m out). Cut 0.2 to 1.4 m above the
physical ground wherever the box is, the drawn rock now stands within: roadside 0.18 m outside its box at worst and 0.22
m short of it (an invisible wall); quarry 0.03 and 0.13; mesas 0.00 and 0.01. Before: 1.23 and 1.85, 4.53 and 7.01,
68.6 and 135.3. Loose rock past a box: talus at most 0.28 m, everything else under 15 cm. Plants are soft, from 14.5 m.

**Finding for the owner (physics, not changed).** Each box stands on the ground at its rock's centre, and the ground
falls toward the road, so on 105 of the 130 quarry-scale rocks the box's foot floats more than 0.4 m above the ground on
part of its outline, mostly the road-facing side (worst 1.08 m), and on 7 of the 27 mesas (worst 5.76 m). The Ryker's
chassis collider spans about 0.14 to 0.38 m above the ground (from its definition), so a car can slide under such an
edge until the ground rises to meet the box: up to 4.5 m under a quarry rock, 75 m under the worst mesa. Before pass 7
the rock floated over those strips (the old meshes started at the box foot); now the drawn rock reaches the ground, so
a car pushing in there would sink into its base. The fit above is measured where the box is; below a box's foot there
is no collider to match. Fixing it means extending those boxes down to the ground, a collider change, so it is left for
the owner.

Tests: `tests/graphics-pass7.test.ts` (6, with `tests/fixtures/rock-fit.ts`); full suite 608/608 and `tsc --noEmit`
clean at `4229cf2`; the staged state of `ff21ef1` passed tsc and 35 targeted tests on its own. The physics arrays were
re-recorded in the browser after the last change. Captures: `p7-a` to `p7-f` (iterations), `p7-final`,
`p7-final-ultra`, `p7-final-low`, `p7-final-medium`; all complete, the only error is the favicon. The shaders compiled
in every capture.

Not verified: frame time (census only; the quiet-PC A/B is owed); wind sway and range fade in motion; a car actually
driving into a rock.

Still weak on Redstone: through the canyon haze the far mesas still read pale at a kilometre (their form is in the
skyline more than the faces); box-true walls make the lowest metre or so of every butte straight-sided; the mesas are
smaller than before (they now match their boxes; the old forms were about 1.5 times larger); talus has to hug the box,
so it stays small; the canyon cards are the P11 forest set, so no true desert shrubs. Across the three routes: Harbor's
barrier gaps (owner decision), Ridge's bare land past 60 m on uphill views and its haystack dry grass up close, and
Redstone's floating collider feet (above).

**Lead review of pass 7 (2026-12-11).** Checked independently at `86b9b28`: `tsc --noEmit` clean and 608/608 tests on
a fresh run; the census re-read from `p7-final`, `p7-final-ultra`, `p7-final-low` and `p7-final-medium` (High +3 draws
on all three frames, triangles -31,372 / +23,028 / -18,770 against `p4-final3`; Ultra +3 draws, at most +65,738
triangles against `p7-base-ultra`; six passes on every frame); no route, tuning, run, simulation, course, career, game
or showroom file changed. `p7-final` was captured before the work was committed, so `rally-day` was captured again at
the committed code (`review-p7`, clean tree): draw calls, triangles, frame mean, contrast and entropy match on all three
frames. **Physics:** the refactor rewrote the obstacle code rather than moving it verbatim, so a text comparison could
not settle it. I ran the committed `loadRallyPresentation` in a CPU-only page myself and compared its output, as exact
JSON, with the dump recorded on 2026-12-08 before any pass-7 code existed: `support` (198,147 floats, 393,216 indices)
and `obstacles` (1,769 boxes) are identical. Honest size at full frame: clear on the large buttes in the canyon, which
now read as ledged rock, and on rock that matches where a car actually stops; modest on the far mesas and the loose
rock; slight on the canyon-floor cover. Still weak: the small roadside rocks still read as stumps, the buttes are dark
and straight-sided at the foot, and the far mesas are pale. Still owed: the owner's decisions on the Harbor barrier gaps
and the Redstone box feet, and the quiet-PC speed A/B.
