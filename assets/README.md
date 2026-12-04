# 3D assets

Low-poly models of the MIRAGE cockpit and of the Namib camp, plus two realistic models made by others:
the CRT TV of the monitor wall and the Minitel of the desk (see [CREDITS.md](CREDITS.md)).

- `assets/blender/*.blend`: Blender sources, one file per group (`characters`, `camp`, `nature`, `cockpit`).
- `frontend/public/models/*.glb`: the exported models, loaded by the viewer in `frontend/src`.

## Conventions

- Units are metres. A model stands on the ground at its origin.
- The front of a model points to -Y in Blender, which is +Z in three.js.
- Our own models: flat shading and plain colour materials only, no texture, no image.
- Models made by others keep their textures, at most 1024 px and stored as WebP (`EXT_texture_webp`).
  No Draco or KTX2: they need extra decoder files.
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

## Looking at the result

```sh
cd frontend
npm install
npm run dev
```

Click the view to take the pointer and turn the head, press Escape to release it.
