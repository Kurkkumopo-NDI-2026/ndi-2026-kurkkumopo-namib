import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { MODEL_NAMES, type ModelName } from "./assets";
import { MOUNTED_SCREENS } from "./screens";

/** Node names the viewer relies on, per model, as exported from Blender. */
const PARTS: Partial<Record<ModelName, readonly string[]>> = {
  "wind-turbine": ["Rotor"],
  "solar-array": ["Panels"],
  antenna: ["Dish"],
  "weather-mast": ["Anemometer"],
  "scout-ch2019": ["Sensor"],
  "mule-qrx16": ["Wheel_1", "Wheel_2", "Wheel_3", "Wheel_4", "Wheel_5", "Wheel_6"],
  drone: ["Prop_1", "Prop_2", "Prop_3", "Prop_4"],
  "crt-tv": ["Screen"],
  "television-01": ["Screen"],
  "television-02": ["Screen"],
  minitel: ["Screen"],
};

/** Empties of the cockpit where the viewer sets the TVs and the Minitel. */
const MOUNTS = MOUNTED_SCREENS.map((name) => name.replace("Screen_", "Mount_"));

function box(name: string): Mesh {
  const mesh = new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial());
  mesh.name = name;
  return mesh;
}

function marker(name: string): Group {
  const group = new Group();
  group.name = name;
  return group;
}

/** Stand-ins for the loaded models, with the same node names, for tests. */
export function fakeModels(): Map<ModelName, Object3D> {
  const models = new Map<ModelName, Object3D>();
  for (const name of MODEL_NAMES) {
    const root = marker(name);
    root.add(box(`${name}_Body`), ...(PARTS[name] ?? []).map(box));
    models.set(name, root);
  }
  const seat = marker("Seat_Camera");
  seat.position.set(0, 1.25, 0);
  models.get("cockpit")?.add(seat, ...MOUNTS.map(marker));
  return models;
}
