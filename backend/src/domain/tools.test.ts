import { describe, expect, it } from "vitest";
import { findTool, functionTools, TOOLS } from "./tools.js";

function order(args: unknown) {
  return findTool("envoyer_ordre")!.input.safeParse(args).success;
}

describe("TOOLS", () => {
  it("has five read tools and two actions, each named once", () => {
    expect(TOOLS.filter((tool) => tool.kind === "read").map((tool) => tool.name)).toEqual([
      "lire_etat_mission",
      "lister_alertes",
      "etat_robots",
      "lire_vigilance",
      "projeter",
    ]);
    expect(TOOLS.filter((tool) => tool.kind === "action").map((tool) => tool.name)).toEqual([
      "envoyer_ordre",
      "basculer_veille",
    ]);
  });

  it("read tools take no argument", () => {
    const read = findTool("lire_vigilance")!;
    expect(read.input.safeParse({}).success).toBe(true);
    expect(read.input.safeParse({ extra: 1 }).success).toBe(false);
  });
});

describe("envoyer_ordre", () => {
  it("takes a plain order alone", () => {
    expect(order({ ordre: "replier_panneaux" })).toBe(true);
    expect(order({ ordre: "replier_panneaux", machine: "mule" })).toBe(false);
  });

  it("needs a machine for the orders to a robot", () => {
    expect(order({ ordre: "reparer", machine: "drone2" })).toBe(true);
    expect(order({ ordre: "deployer" })).toBe(false);
    expect(order({ ordre: "rappeler", machine: "rover" })).toBe(false);
  });

  it("needs a crisis and an option to choose", () => {
    expect(order({ ordre: "choisir", crise: 3, option: 1 })).toBe(true);
    expect(order({ ordre: "choisir", crise: 3 })).toBe(false);
    expect(order({ ordre: "choisir", crise: 3, option: 3 })).toBe(false);
    expect(order({ ordre: "demarrer_groupe", crise: 3, option: 1 })).toBe(false);
  });

  it("refuses an unknown order", () => {
    expect(order({ ordre: "danser" })).toBe(false);
  });
});

describe("basculer_veille", () => {
  it("takes a device and a position", () => {
    const standby = findTool("basculer_veille")!.input;
    expect(standby.safeParse({ appareil: "lab", veille: true }).success).toBe(true);
    expect(standby.safeParse({ appareil: "frigo", veille: true }).success).toBe(false);
    expect(standby.safeParse({ appareil: "lab" }).success).toBe(false);
  });
});

describe("projeter", () => {
  const project = (args: unknown) => findTool("projeter")!.input.safeParse(args).success;

  it("takes an order of envoyer_ordre, checked the same way", () => {
    expect(project({ ordre: "demarrer_groupe" })).toBe(true);
    expect(project({ ordre: "rappeler", machine: "drone1" })).toBe(true);
    expect(project({ ordre: "choisir", crise: 2, option: 0 })).toBe(true);
    expect(project({ ordre: "rappeler" })).toBe(false);
    expect(project({ ordre: "danser" })).toBe(false);
  });

  it("takes a device and a position of basculer_veille, alone", () => {
    expect(project({ appareil: "lab", veille: true })).toBe(true);
    expect(project({ appareil: "lab" })).toBe(false);
    expect(project({ veille: true })).toBe(false);
    expect(project({ appareil: "lab", veille: true, ordre: "demarrer_groupe" })).toBe(false);
  });

  it("needs one or the other", () => {
    expect(project({})).toBe(false);
    expect(project({ machine: "mule" })).toBe(false);
    expect(project({ ordre: "demarrer_groupe", couleur: "rouge" })).toBe(false);
  });
});

describe("findTool", () => {
  it("is undefined for an unknown name", () => {
    expect(findTool("ouvrir_le_sas")).toBeUndefined();
  });
});

describe("functionTools", () => {
  it("draws the OpenAI functions from the zod schemas, without the JSON Schema dialect", () => {
    const [standby] = functionTools([findTool("basculer_veille")!]);
    expect(standby).toEqual({
      type: "function",
      function: {
        name: "basculer_veille",
        description: findTool("basculer_veille")!.description,
        parameters: {
          type: "object",
          properties: {
            appareil: expect.objectContaining({ type: "string", enum: expect.arrayContaining(["lab"]) }),
            veille: expect.objectContaining({ type: "boolean" }),
          },
          required: ["appareil", "veille"],
          additionalProperties: false,
        },
      },
    });
  });
});
