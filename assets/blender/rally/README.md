# Redstone Rally scenery

Original procedural scenery authored for this game in Blender 4.5.2, September 2026.
`redstone-scenery.blend` is the editable, packed source. No purchased vehicle or rider source is included.

Rebuild from the repository root:

```powershell
& .tools/blender-4.5.2-windows-x64/blender.exe --background --factory-startup --disable-autoexec --python scripts/build-rally-scenery.py
```

The generator writes ten GLBs to `public/assets/rally/`: three sandstone buttes, the far mesas
(`redstone-mesas.glb`, one form per butte variant), two ponderosa variants, deadwood, a timber stack, a
marshal hut, and a quarry gantry. The pine needle atlas is generated from original strokes and packed
into the source and tree GLBs. Each butte has at most 2,596 triangles and each mesa 2,340.
`scenery.json` records each export.

Graphics pass 7 (December 2026) rebuilt the sandstone. A car can reach every rock, so up to car height
each butte stands on its collision box (3.5 x 5.6 x 2.3 kit units from the placement's ground), with
joints a few centimetres deep; above that come broken cap-rock ledges, dipping beds and a flat cap.
The far mesas stand on their box only in their lowest 0.3 units; `src/rally/mesas.ts` carries that
foot onto each mesa's own ground at load. Above it a talus apron climbs inward to buttressed cliffs, a
bench, a cap-rock band and a rim, one end stepping down. `tests/graphics-pass7.test.ts` cuts the
exported meshes at car height against every box.

`src/rally/layout.ts` places the kit deterministically around the physical course and builds the
collision boxes from the placements alone. Original models use 22 shared near/far instanced batches;
near instances cast shadows. The 27 far mesas draw as one baked mesh. Existing licensed P11
broadleaf trees, understory, and ground materials supplement this kit. Their existing source and
license records remain authoritative. The route and its matching support meshes are authored in
`src/rally/route.ts`; the broad terrain mesh and scenery collision boxes are built at scene load.

`public/assets/rally/thumbnail.jpg` is an actual in-game capture of the stage.
