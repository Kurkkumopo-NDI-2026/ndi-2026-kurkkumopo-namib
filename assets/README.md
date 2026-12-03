# 3D assets

Models of the MIRAGE cockpit and of the Namib camp. Some are made by others (see [CREDITS.md](CREDITS.md)): the TVs
of the monitor wall, the Minitel of the desk, and the scanned rocks and dead tree of the desert.

- `assets/blender/*.blend`: Blender sources, one file per group (`characters`, `camp`, `nature`, `cockpit`).
- `frontend/public/models/*.glb`: the exported models, loaded by the viewer in `frontend/src`.

## Conventions

- Units are metres. A model stands on the ground at its origin.
- The front of a model points to -Y in Blender, which is +Z in three.js.
- Cockpit models of our own: flat shading and plain colour materials only, no texture, no image.
- Models made by others keep their textures, at most 1024 px and stored as WebP (`EXT_texture_webp`).
  No Draco or KTX2: they need extra decoder files.
- Outdoor models are seen from a drone 30 m up, on a 768 by 576 feed: a few hundred to a few thousand triangles,
  textures of 512 px at most (256 px for small props).
- Each model is one root empty with a merged body mesh, plus one separate object per moving part.
- No animation is baked: the viewer moves the parts in code.

## Names the code relies on

| Model | Node | Used for |
|---|---|---|
| `cockpit` | `Mount_Drone`, `Mount_Checklist`, `Mount_Metrics`, `Mount_Alerts`, `Mount_Aux_1`, `Mount_Aux_2` | Empties of the TV wall: the viewer sets a TV on each, at its origin. `SCREEN_DEVICES` in `frontend/src/scene/cockpit.ts` says which of the three TV models goes where. |
| `cockpit` | `Mount_Minitel` | Empty on the desk where the viewer sets the `minitel`. |
| `cockpit` | `Seat_Camera` | Position of the head of the seated player. |
| `crt-tv`, `television-01`, `television-02`, `minitel` | `Screen` | Glass of the tube, with 0..1 UVs, that receives a live picture. The viewer renames it after its mount: `Mount_Drone` gets `Screen_Drone`. |
| `wind-turbine` | `Rotor` | Spins around its shaft. |
| `antenna` | `Dish` | Sweeps around the mast. |
| `weather-mast` | `Anemometer` | Spins. |
| `scout-ch2019` | `Sensor` | Turns on top of the mast. |
| `mule-qrx16` | `Wheel_1` to `Wheel_6` | Wheels, not animated yet. |
| `drone` | `Prop_1` to `Prop_4` | Propellers, not animated yet. |
| `explorer` | `Arm_L`, `Arm_R`, `Leg_L`, `Leg_R` | Limbs pivoting at shoulder and hip, not animated yet. |
| `helipad` | `Windsock` | Not animated yet. |
| `solar-array` | `Panels` | The three panels, hinged together along X at 0.8 m: not animated yet. |
| `viper` | `Head` | Not animated yet. |

The TV is loaded once and shared: the six copies reuse its geometry and textures.
Renaming one of the nodes used by the viewer breaks it: `frontend/src/scene/cockpit.ts` and
`frontend/src/scene/outdoor.ts` look them up by name.

## Exporting a model

1. Open the `.blend` of the group and select the root empty of the model with all its children.
2. Move the root to the world origin for the export.
3. File > Export > glTF 2.0, format glTF Binary, with "Selected Objects", "Apply Modifiers" and "+Y Up" ticked,
   animations off.
4. Save as `frontend/public/models/<model>.glb`, the name listed in `frontend/src/scene/assets.ts`.

A new model also needs an entry in `MODEL_NAMES`, and in `CAMP_LAYOUT` if it stands outdoors.

## The CRT TV and the Minitel

They come from Sketchfab downloads (see [CREDITS.md](CREDITS.md)), which are not kept in the repo: 30.7 MB for the TV
and 10.5 MB for the Minitel. They were prepared in Blender, then exported as above with the image format set to WebP
(quality 80):

1. Import the glTF and apply the transforms of the Sketchfab root nodes to the meshes, then delete the empties.
2. TV: keep the first UV map, drop the specular map, scale the textures down to 1024 px. Minitel: delete the power
   cord and its plug, decimate the keys to a quarter (Decimate modifier, ratio 0.25), give the keys their single shared
   material, join everything into one mesh, scale the 2048 px textures down to 1024 px and the 1024 px ones to 512 px.
3. Turn the front to -Y, put the origin at the centre of the footprint on the floor. The TV is scaled by 1.8, a
   28-inch set of 0.71 m by 0.60 m. The Minitel is scaled to 0.27 m high.
4. Add the `Screen` object, child of the root: a grid facing -Y with 0..1 UVs, 2 to 3 mm in front of the glass.
   On the TV it is 16 by 12 cells following the curve of the tube, its corners pulled in a little so they stay inside
   the bezel. On the Minitel it is a flat quad of 0.208 m by 0.151 m.
5. Export to `crt-tv.glb` and `minitel.glb`: 0.15 MB and 0.53 MB.

`television-01` and `television-02` come from Poly Haven (CC0, glTF with 1024 px textures). They already face -Y with
their origin on the floor, so they only need three steps:

1. Scale them to fill a shelf of the wall, 0.71 m wide and 0.60 m high: 1.18 for Television 01, 1.46 for
   Television 02. Move them back so that their front stands where the front of `crt-tv` stands.
2. Add the `Screen` object as above, 16 by 12 cells following the glass, 3 mm in front of it.
3. Export with the image format set to WebP (quality 75): 0.27 MB and 0.20 MB.

## Rocks and dead tree

The three rocks are [Poly Haven](https://polyhaven.com) scans of Namaqualand boulders (CC0), taken as glTF with 1k
textures. Each one is prepared the same way in Blender:

1. Import the glTF, apply the transforms, scale the rock to the size of the one it replaces (2.6 m, 1.9 m, 3.2 m
   along its longest side).
2. Decimate it (Decimate modifier, collapse) down to 600 to 800 triangles.
3. Multiply the colour map by the occlusion channel of the ARM map, then drop the ARM map: the rock stays fully rough.
   Scale the colour map down to 512 px and the normal map to 256 px.
4. Centre the footprint on the origin and sink the rock by 6 % of its height, so that it sits in the sand.
5. Export as above with the image format set to WebP (quality 78).

`dead-acacia` is now a dead quiver tree, the tree of the Namib: the Poly Haven `dead_quiver_trunk` scan, scaled by
1.15 and decimated to 500 triangles, crowned with our own forked branches (tapered cylinders forking in two three
times), whose colour is baked into a 128 px texture. The file keeps its old name so the code does not change.

## Robots and camp equipment

The robots (`mule-qrx16`, `scout-ch2019`, `drone`) and the camp equipment (`tent-lab`, `solar-array`,
`wind-turbine`, `antenna`, `weather-mast`, `water-tank`, `battery`, `helipad`) are our own, built in Blender by a
Python script:

1. Shapes with bevelled edges (boxes, cylinders, revolved profiles for the tyres and rims, tubes for frames and
   arms), smooth shaded by angle (40 degrees).
2. One procedural material per surface (paint, rubber, steel, glass, lights): base colour with noise, grime in the
   crevices (ambient occlusion), sand dust on the faces turned up, and a bump for tyre tread and panel lines.
3. All meshes of a model unwrapped together (Smart UV Project) and baked with Cycles into one colour map and one
   normal map: 512 px for the mule, the field lab, the solar array and the helipad, 256 px for the others. Only the
   models with tread, panel lines or matting get a normal map. The materials then keep only these maps, with their
   roughness and metalness as plain values, and an emission for the lights. Metalness stays at 0.35 at most: the
   drone feed has no environment map, and a fully metallic surface would render almost black.
4. Some carry Poly Haven props (CC0, see [CREDITS.md](CREDITS.md)), decimated and joined to their body with their
   own 256 px colour and 128 px normal maps, their ARM map dropped: jerrycans and a crate on the mule, crates and a drum by the field lab, jerrycans by the water
   tank, a generator by the batteries.
5. Export as above, WebP quality 78.

The helipad has three charging pads wired to a charger, where the drones land to recharge. The moving parts
(wheels, propellers, sensor head, rotor, dish, anemometer, windsock) keep their pivot where the old
models had it, so the viewer and its tests do not change.

`explorer` (bush hat, field shirt, cargo trousers, trekking pack) and `viper` (a Peringuey's adder, its body swept
along an S curve, dark blotches from a Voronoi pattern) are built the same way, with a 256 px colour map and no normal
map. The arms of the explorer now pivot at his real shoulders, 0.2 m from his axis.

## Looking at the result

```sh
cd frontend
npm install
npm run dev
```

Click the view to take the pointer and turn the head, press Escape to release it.
