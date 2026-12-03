import { Group, Mesh, MeshStandardMaterial, BoxGeometry, type Object3D } from "three";
import { MODEL_NAMES, type ModelName } from "./assets";

/** Node names the viewer relies on, per model, as exported from Blender. */
const PARTS: Partial<Record<ModelName, readonly string[]>> = {
  "wind-turbine": ["Rotor"],
  antenna: ["Dish"],
  "weather-mast": ["Anemometer"],
  "scout-ch2019": ["Sensor"],
  cockpit: [
    "Screen_Drone",
    "Screen_Checklist",
    "Screen_Metrics",
    "Screen_Alerts",
    "Screen_Minitel",
    "Screen_Aux_1",
    "Screen_Aux_2",
  ],
};

function box(name: string): Mesh {
  const mesh = new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial());
  mesh.name = name;
  return mesh;
}

/** Stand-ins for the loaded models, with the same node names, for tests. */
export function fakeModels(): Map<ModelName, Object3D> {
  const models = new Map<ModelName, Object3D>();
  for (const name of MODEL_NAMES) {
    const root = new Group();
    root.name = name;
    root.add(box(`${name}_Body`), ...(PARTS[name] ?? []).map(box));
    models.set(name, root);
  }
  const seat = new Group();
  seat.name = "Seat_Camera";
  seat.position.set(0, 1.25, 0);
  models.get("cockpit")?.add(seat);
  return models;
}
