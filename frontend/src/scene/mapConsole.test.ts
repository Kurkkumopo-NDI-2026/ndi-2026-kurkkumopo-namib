import { type Object3D, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { findScreen, seatPosition } from "./cockpit";
import { buildMapConsole } from "./mapConsole";
import { fakeModels } from "./testModels";

/** The fake cockpit, its desk mount where the real model has it. */
function cockpit(): Object3D {
  const model = fakeModels().get("cockpit") as Object3D;
  model.getObjectByName("Mount_Minitel")?.position.set(0, 0.755, -0.8);
  return model;
}

describe("buildMapConsole", () => {
  it("puts a glass named as a monitor, with the picture on it, on the desk left of the seat", () => {
    const model = cockpit();
    const picture = new MeshBasicMaterial();
    const glass = buildMapConsole(model, picture);
    expect(findScreen(model, "Screen_Map")).toBe(glass);
    expect(glass.material).toBe(picture);
    const centre = glass.getWorldPosition(new Vector3());
    expect(centre.x).toBeLessThan(-0.9);
    expect(centre.y).toBeGreaterThan(0.755);
    expect(centre.y).toBeLessThan(seatPosition(model).y);
  });

  it("turns the glass towards the eyes of the seated player", () => {
    const model = cockpit();
    const glass = buildMapConsole(model, new MeshBasicMaterial());
    const facing = new Vector3(0, 0, 1).applyQuaternion(glass.getWorldQuaternion(new Quaternion()));
    const toSeat = seatPosition(model).sub(glass.getWorldPosition(new Vector3())).normalize();
    expect(facing.dot(toSeat)).toBeGreaterThan(0.99);
  });

  it("runs the picture coordinates top down, as on the glass of the TVs, for the tube shader to turn them upright", () => {
    const glass = buildMapConsole(cockpit(), new MeshBasicMaterial());
    const uv = glass.geometry.getAttribute("uv");
    const position = glass.geometry.getAttribute("position");
    for (let i = 0; i < uv.count; i += 1) {
      expect(uv.getY(i)).toBe(position.getY(i) > 0 ? 0 : 1);
    }
  });

  it("fails clearly without the desk mount", () => {
    const model = cockpit();
    model.getObjectByName("Mount_Minitel")?.removeFromParent();
    expect(() => buildMapConsole(model, new MeshBasicMaterial())).toThrow("has no node named Mount_Minitel");
  });
});
