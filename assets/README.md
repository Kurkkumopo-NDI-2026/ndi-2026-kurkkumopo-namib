# 3D assets

Low-poly models of the MIRAGE cockpit and of the Namib camp.

- `assets/blender/*.blend`: Blender sources, one file per group (`characters`, `camp`, `nature`, `cockpit`).
- `frontend/public/models/*.glb`: the exported models, loaded by the viewer in `frontend/src`.

## Conventions

- Units are metres. A model stands on the ground at its origin.
- The front of a model points to -Y in Blender, which is +Z in three.js.
- Flat shading and plain colour materials only: no texture, no image.
- Each model is one root empty with a merged body mesh, plus one separate object per moving part.
- No animation is baked: the viewer moves the parts in code.

## Names the code relies on

| Model | Node | Used for |
|---|---|---|
| `cockpit` | `Screen_Drone`, `Screen_Checklist`, `Screen_Metrics`, `Screen_Alerts`, `Screen_Minitel`, `Screen_Aux_1`, `Screen_Aux_2` | Monitor glass. A quad with 0..1 UVs that receives a live picture. |
| `cockpit` | `Seat_Camera` | Position of the head of the seated player. |
| `wind-turbine` | `Rotor` | Spins around its shaft. |
| `antenna` | `Dish` | Sweeps around the mast. |
| `weather-mast` | `Anemometer` | Spins. |
| `scout-ch2019` | `Sensor` | Turns on top of the mast. |
| `mule-qrx16` | `Wheel_1` to `Wheel_6` | Wheels, not animated yet. |
| `drone` | `Prop_1` to `Prop_4` | Propellers, not animated yet. |
| `explorer` | `Arm_L`, `Arm_R`, `Leg_L`, `Leg_R` | Limbs pivoting at shoulder and hip, not animated yet. |
| `helipad` | `Windsock` | Not animated yet. |
| `viper` | `Head` | Not animated yet. |

Renaming one of the nodes used by the viewer breaks it: `frontend/src/scene/cockpit.ts` and
`frontend/src/scene/outdoor.ts` look them up by name.

## Exporting a model

1. Open the `.blend` of the group and select the root empty of the model with all its children.
2. Move the root to the world origin for the export.
3. File > Export > glTF 2.0, format glTF Binary, with "Selected Objects", "Apply Modifiers" and "+Y Up" ticked,
   animations off.
4. Save as `frontend/public/models/<model>.glb`, the name listed in `frontend/src/scene/assets.ts`.

A new model also needs an entry in `MODEL_NAMES`, and in `CAMP_LAYOUT` if it stands outdoors.

## Looking at the result

```sh
cd frontend
npm install
npm run dev
```

Click the view to take the pointer and turn the head, press Escape to release it.
