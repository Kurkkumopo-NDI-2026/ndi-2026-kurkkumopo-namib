import { describe, expect, it } from "vitest";
import { launchExpedition } from "../game/expedition";
import { TERRITORY_CELLS } from "../game/exploration";
import { itineraryTo } from "../game/itinerary";
import { SITE_IDS, SITES } from "../game/sites";
import { type MissionState, startMission } from "../game/state";
import { toMapAt } from "./mapDraw";
import type { MapView, Shape } from "./mapShapes";
import { fogShapes, formatDuration, panelShapes, pickedSite, routeShapes, siteLabels, siteMarks, siteShapes } from "./mapTerritory";

const start = startMission(3);
const territory: MapView = { scale: "territory", selected: 0 };
/** The morning the QG sent the map of the canyon: the mule may drive there. */
const charted: MissionState = { ...start, survey: { ...start.survey, analysis: 1 } };

function withFound(state: MissionState, sites: readonly (typeof SITE_IDS)[number][]): MissionState {
  const found = sites.map((site) => ({ site, day: 1, minute: 300 }));
  return { ...state, exploration: { ...state.exploration, found } };
}

function texts(shapes: readonly Shape[]): string[] {
  return shapes.flatMap((shape) => (shape.kind === "text" ? [shape.text] : []));
}

describe("fogShapes", () => {
  it("darkens the territory not explored, in runs along each row, and nothing once all is known", () => {
    const fog = fogShapes(start, "territory");
    expect(fog.length).toBeGreaterThan(10);
    expect(fog.every((shape) => shape.kind === "rect" && shape.tone === "back" && shape.fill)).toBe(true);
    const all = { ...start, exploration: { ...start.exploration, explored: TERRITORY_CELLS.map((_, index) => index) } };
    expect(fogShapes(all, "territory")).toEqual([]);
    const none = { ...start, exploration: { ...start.exploration, explored: [] } };
    expect(fogShapes(none, "territory")).toHaveLength(16);
  });

  it("leaves out what falls outside the frame of the camp", () => {
    const none = { ...start, exploration: { ...start.exploration, explored: [] } };
    expect(fogShapes(none, "camp").length).toBeLessThan(16);
  });
});

describe("siteShapes", () => {
  it("draws the sites discovered only, the one picked brighter", () => {
    expect(siteShapes(start, territory)).toEqual([]);
    const shapes = siteShapes(withFound(start, ["seep", "arch"]), { ...territory, selected: 1 });
    expect(shapes).toHaveLength(4);
    const [x, y] = toMapAt("territory", SITES.arch.x, SITES.arch.z);
    expect(shapes).toContainEqual({ kind: "circle", x, y, r: 13, tone: "ink", fill: false, dashed: false });
    expect(pickedSite(withFound(start, ["seep", "arch"]), { ...territory, selected: 3 })).toBe(SITES.arch);
    expect(pickedSite(start, territory)).toBeNull();
    expect(siteShapes(withFound(start, ["belvedere", "arch"]), { scale: "camp", selected: 0 })).toHaveLength(2);
    expect(siteShapes(withFound(start, ["belvedere"]), { scale: "camp", selected: 0, pan: [508, 0] })).toEqual([]);
  });

  it("names the sites drawn, the one picked first, above its circle or round it", () => {
    const known = withFound(start, ["seep", "arch"]);
    const labels = siteLabels(known, { ...territory, selected: 1 });
    expect(labels.map(({ words, tone }) => [words, tone])).toEqual([
      ["ARCHE DE PIERRE", "ink"],
      ["SOURCE DU CANYON", "warning"],
    ]);
    const [x, y] = toMapAt("territory", SITES.arch.x, SITES.arch.z);
    expect(labels[0].spots[0]).toEqual({ x, y: y - 13 - 8, align: "center" });
    expect(labels[0].spots).toHaveLength(4);
    expect(siteMarks(known, territory)).toContainEqual([x - 3, y - 3, x + 3, y + 3]);
  });
});

describe("routeShapes", () => {
  it("dashes the itinerary planned to the site picked, and draws the one driven solid", () => {
    const known = withFound(charted, ["seep"]);
    const [planned] = routeShapes(known, territory);
    expect(planned).toMatchObject({ kind: "line", tone: "warning", dashed: true });
    const driven = routeShapes(launchExpedition(known, "seep"), territory);
    expect(driven).toEqual([
      { kind: "line", points: itineraryTo("seep")!.path.map(([x, z]) => toMapAt("territory", x, z)), tone: "ink", width: 3 },
    ]);
    expect(routeShapes(start, territory)).toEqual([]);
    expect(routeShapes(withFound(start, ["summit"]), territory)).toEqual([]);
  });
});

describe("formatDuration", () => {
  it("gives hours and minutes", () => {
    expect(formatDuration(65.4)).toBe("1 H 05");
    expect(formatDuration(600)).toBe("10 H 00");
  });
});

describe("panelShapes", () => {
  it("asks to fly the drone while no site is known", () => {
    const words = texts(panelShapes(start, territory));
    expect(words[0]).toMatch(/^0 \/ 10 SITES · \d/);
    expect(words).toContain("AUCUN SITE CONNU");
    expect(words).toContain("T, MOLETTE : ECHELLE CAMP");
    expect(words).not.toContain("CHIFFRE, HAUT BAS : SITE");
    expect(words).not.toContain("ENTREE : ENVOYER LA MULE");
  });

  it("offers the keys that pick a site only once there are two to pick from", () => {
    expect(texts(panelShapes(withFound(start, ["seep"]), territory))).not.toContain("CHIFFRE, HAUT BAS : SITE");
    expect(texts(panelShapes(withFound(start, ["seep", "arch"]), territory))).toContain("CHIFFRE, HAUT BAS : SITE");
  });

  it("lists the sites by digit, the one picked on a bright band, and the expedition there", () => {
    const shapes = panelShapes(withFound(charted, ["belvedere", "seep"]), { ...territory, selected: 1 });
    const words = texts(shapes);
    expect(words).toEqual(expect.arrayContaining(["1 BELVEDERE DU CANYON", "2 SOURCE DU CANYON", "MULE VERS CE SITE"]));
    expect(shapes).toContainEqual(expect.objectContaining({ kind: "text", text: "2 SOURCE DU CANYON", tone: "back" }));
    expect(words).toContain("PASSAGE ETROIT : LIT DU CANYON");
    expect(words).toContain("ENTREE : ENVOYER LA MULE");
    expect(words.some((word) => word.startsWith("ALLER-RETOUR "))).toBe(true);
  });

  it("says why the mule cannot go", () => {
    const uncharted = texts(panelShapes(withFound(start, ["seep"]), territory));
    expect(uncharted.some((word) => word.startsWith("CANYON SANS CARTE"))).toBe(true);
    const words = texts(panelShapes(withFound(start, ["summit"]), territory));
    expect(words).toContain("AUCUN PASSAGE POUR LA MULE");
    expect(words.some((word) => word.startsWith("ALLER-RETOUR"))).toBe(false);
  });

  it("follows the expedition under way", () => {
    const sent = launchExpedition(withFound(start, ["arch"]), "arch");
    const words = texts(panelShapes(sent, territory));
    expect(words).toContain("MULE EN EXPEDITION");
    expect(words.some((word) => word.startsWith("RESTE "))).toBe(true);
  });
});
