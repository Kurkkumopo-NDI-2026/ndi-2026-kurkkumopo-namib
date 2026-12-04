import { describe, expect, it } from "vitest";
import { inZone, PLAY_AREA, ZONE_IDS, ZONES } from "./zones";

describe("ZONES", () => {
  it("names every zone after its id", () => {
    expect(ZONE_IDS.map((id) => ZONES[id].id)).toEqual(ZONE_IDS);
  });

  it("puts the helisurface and the solar field in the camp", () => {
    expect(inZone(ZONES.camp, ZONES.helisurface.x, ZONES.helisurface.z)).toBe(true);
    expect(inZone(ZONES.camp, ZONES.solarField.x, ZONES.solarField.z)).toBe(true);
  });

  it("keeps Dune 7 and the sampling site out of the camp and inside the play area", () => {
    for (const zone of [ZONES.dune7, ZONES.sampling]) {
      expect(Math.hypot(zone.x, zone.z) - zone.radius).toBeGreaterThan(ZONES.camp.radius);
      expect(zone.x - zone.radius).toBeGreaterThan(PLAY_AREA.minX);
      expect(zone.x + zone.radius).toBeLessThan(PLAY_AREA.maxX);
      expect(zone.z - zone.radius).toBeGreaterThan(PLAY_AREA.minZ);
      expect(zone.z + zone.radius).toBeLessThan(PLAY_AREA.maxZ);
    }
  });
});

describe("inZone", () => {
  it("counts the edge in and what lies beyond out", () => {
    expect(inZone(ZONES.dune7, 45 + 18, -35)).toBe(true);
    expect(inZone(ZONES.dune7, 45 + 18.1, -35)).toBe(false);
  });
});
