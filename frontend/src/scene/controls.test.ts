import { type Mesh, type MeshStandardMaterial, type Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { applyCommand } from "../game/commands";
import { type MissionState, startMission } from "../game/state";
import { CONTROLS } from "./controlLayout";
import { approach, buildSwitchboard, paintPlate, type PlatePen } from "./controls";
import { fakeModels } from "./testModels";

const mission = startMission(1);

function setup() {
  const words: string[] = [];
  const pen = { fillRect: () => undefined, fillText: (word: string) => words.push(word) };
  const cockpit = fakeModels().get("cockpit") as Object3D;
  const board = buildSwitchboard(cockpit, () => ({ getContext: () => pen }) as unknown as HTMLCanvasElement);
  return { cockpit, board, words };
}

function control(board: ReturnType<typeof setup>["board"], name: string) {
  const group = board.root.getObjectByName(name) as Object3D;
  const [, bulb, moving] = group.children;
  const lamp = () => ((bulb as Mesh).material as MeshStandardMaterial).emissive.getHex();
  return { group, moving, lamp };
}

describe("buildSwitchboard", () => {
  it("sets two panels on the desk, either side of the Minitel and towards the seat", () => {
    const { cockpit, board } = setup();
    expect(board.root.parent?.name).toBe("Mount_Minitel");
    cockpit.updateMatrixWorld(true);
    const power = board.root.getObjectByName("Switchboard_Power")?.getWorldPosition(new Vector3());
    const camp = board.root.getObjectByName("Switchboard_Camp")?.getWorldPosition(new Vector3());
    expect(power?.x).toBeCloseTo(-0.45);
    expect(camp?.x).toBeCloseTo(0.45);
    expect(camp?.z).toBeCloseTo(0.08);
  });

  it("builds every control with a plate bearing its word", () => {
    const { board, words } = setup();
    for (const spec of CONTROLS) {
      expect(board.root.getObjectByName(spec.name)).toBeDefined();
    }
    expect(words).toEqual(CONTROLS.map((spec) => spec.plate));
  });

  it("leaves every plate clear of the bezel of its control, so that its word reads", () => {
    const { board } = setup();
    for (const spec of CONTROLS) {
      const [base, , , plate] = (board.root.getObjectByName(spec.name) as Object3D).children as Mesh[];
      const depthOf = (mesh: Mesh): number => {
        mesh.geometry.computeBoundingBox();
        const size = mesh.geometry.boundingBox!.getSize(new Vector3());
        // A plate lies flat: its depth on the panel is the height of its plane.
        return (mesh === plate ? size.y : size.z) * mesh.scale.z;
      };
      expect(base.position.z + depthOf(base) / 2).toBeLessThan(plate.position.z - depthOf(plate) / 2);
    }
  });

  it("tells which control a part belongs to, and none for the panels", () => {
    const { board } = setup();
    const economy = control(board, "Control_economy");
    expect(board.controlOf(economy.moving)?.name).toBe("Control_economy");
    expect(board.controlOf(economy.moving.children[0])?.target).toEqual({ kind: "economy" });
    const panel = board.root.getObjectByName("Switchboard_Power")?.children[0].children[0] as Object3D;
    expect(board.controlOf(panel)).toBeNull();
  });
});

describe("showing the mission", () => {
  it("sets every control at once on the first frame, lamps lit", () => {
    const { board } = setup();
    board.show(mission, 5);
    const economy = control(board, "Control_economy");
    expect(economy.moving.rotation.x).toBeCloseTo(0.6);
    expect(economy.lamp()).toBe(0);
    expect(control(board, "Control_shelter").moving.rotation.x).toBeCloseTo(-0.6);
    expect(control(board, "Control_shelter").lamp()).toBe(0x35ff6a);
    expect(control(board, "Control_repair").lamp()).toBe(0);
    const glow = (name: string) => ((control(board, name).moving as Mesh).material as MeshStandardMaterial).emissive;
    expect(control(board, "Control_scout").moving.position.y).toBeCloseTo(0.003);
    expect(glow("Control_scout").r).toBeCloseTo(0.55);
    expect(control(board, "Control_mule").moving.position.y).toBeCloseTo(0.01);
    expect(glow("Control_mule").r).toBe(0);
    expect(control(board, "Control_generator").lamp()).toBe(0);
  });

  it("eases a control into its new position when the mission changes, and lights its lamp at once", () => {
    const { board } = setup();
    board.show(mission, 5);
    const saving = applyCommand(mission, { type: "economy", on: true });
    const economy = control(board, "Control_economy");
    board.show(saving, 5.09);
    expect(economy.moving.rotation.x).toBeCloseTo(0);
    expect(economy.lamp()).toBe(0x35ff6a);
    board.show(saving, 5.3);
    expect(economy.moving.rotation.x).toBeCloseTo(-0.6);
  });

  it("pulls the shelter brake towards the seat and shows broken turbines in red", () => {
    const { board } = setup();
    const camp = { ...mission.camp, panelsFolded: true, turbinesBraked: true, turbinesBroken: true };
    const braked: MissionState = { ...mission, camp };
    board.show(braked, 1);
    const turbines = control(board, "Control_shelter");
    expect(turbines.moving.rotation.x).toBeCloseTo(0.6);
    expect(turbines.lamp()).toBe(0xff2a2a);
  });

  it("stands still when the clock goes back", () => {
    const { board } = setup();
    board.show(mission, 5);
    board.show(applyCommand(mission, { type: "shelter", on: true }), 4);
    expect(control(board, "Control_shelter").moving.rotation.x).toBeCloseTo(-0.6);
  });
});

describe("approach", () => {
  it("moves up or down by at most a step, and stops on the target", () => {
    expect(approach(0, 1, 0.25)).toBe(0.25);
    expect(approach(1, 0, 0.25)).toBe(0.75);
    expect(approach(0.9, 1, 0.25)).toBe(1);
    expect(approach(0.1, 0, Infinity)).toBe(0);
  });
});

it("paints a dark word in the middle of a light plate", () => {
  const calls: string[] = [];
  const pen = {
    fillRect: (...rect: number[]) => calls.push(`rect ${rect.join(",")}`),
    fillText: (word: string, x: number, y: number, most: number) => calls.push(`text ${word} ${x},${y} within ${most}`),
  } as unknown as PlatePen;
  paintPlate(pen, "LABO");
  expect(calls).toEqual(["rect 0,0,512,108", "text LABO 256,54 within 480"]);
  expect(pen).toMatchObject({ fillStyle: "#0b0d0e", textAlign: "center", textBaseline: "middle" });
});
