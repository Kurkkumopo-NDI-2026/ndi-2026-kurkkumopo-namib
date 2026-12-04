import { describe, expect, it } from "vitest";
import { groundAt } from "./relief";
import { destination, SITE_IDS, SITES } from "./sites";
import { DRONE_SPEED } from "./survey";
import { PLAY_AREA, ZONES } from "./zones";

describe("SITES", () => {
  it("names every site after its id, with a line for MIRA and what it brings", () => {
    expect(SITE_IDS.map((id) => SITES[id].id)).toEqual(SITE_IDS);
    expect(SITE_IDS.length).toBeGreaterThanOrEqual(8);
    for (const site of Object.values(SITES)) {
      expect(site.line.length).toBeGreaterThan(20);
      expect(site.brings.length).toBeGreaterThan(3);
    }
  });

  it("spreads them from one short flight to most of a battery from the camp, inside the territory", () => {
    const distances = Object.values(SITES).map(({ x, z }) => Math.hypot(x, z));
    expect(Math.min(...distances) / DRONE_SPEED).toBeLessThan(25);
    expect(Math.max(...distances) / DRONE_SPEED).toBeLessThan(60);
    for (const { x, z, radius } of Object.values(SITES)) {
      expect(Math.abs(x) + radius).toBeLessThan(PLAY_AREA.maxX);
      expect(Math.abs(z) + radius).toBeLessThan(PLAY_AREA.maxZ);
      expect(Math.hypot(x, z) - radius).toBeGreaterThan(ZONES.camp.radius + 20);
    }
  });

  it("sits each one on the ground it is about", () => {
    expect(groundAt(SITES.seep.x, SITES.seep.z)).toBe("canyonBed");
    expect(groundAt(SITES.acacia.x, SITES.acacia.z)).toBe("canyonBed");
    expect(groundAt(SITES.belvedere.x, SITES.belvedere.z)).toBe("rock");
    expect(groundAt(SITES.crevasses.x, SITES.crevasses.z)).toBe("crevasses");
    expect(groundAt(SITES.summit.x, SITES.summit.z)).toBe("massif");
    expect(groundAt(SITES.saltPan.x, SITES.saltPan.z)).toBe("salt");
    for (const id of ["arch", "wreck", "cairns", "mouth"] as const) {
      expect(["dunes", "rock", "canyonBed"]).toContain(groundAt(SITES[id].x, SITES[id].z));
    }
  });
});

describe("destination", () => {
  it("gives the centre and the name of a zone or of a site", () => {
    expect(destination("dune7")).toMatchObject({ x: 45, z: -35, label: "Dune 7" });
    expect(destination("seep")).toEqual({ x: -101, z: 24, label: "Source du canyon" });
  });
});
