/** A named place of the raid, as a circle on the ground. */
export interface Zone {
  readonly id: ZoneId;
  /** Name shown on the map TV. */
  readonly label: string;
  /** Centre in the world frame of the outdoor scene: metres, the camp on the origin, y up. */
  readonly x: number;
  readonly z: number;
  /** In metres. */
  readonly radius: number;
}

export const ZONE_IDS = ["camp", "helisurface", "solarField", "dune7", "sampling"] as const;
export type ZoneId = (typeof ZONE_IDS)[number];

/** The places of the raid, in the frame of the outdoor scene, all within a short flight of the camp. */
export const ZONES: Readonly<Record<ZoneId, Zone>> = {
  camp: { id: "camp", label: "Camp", x: 0, z: 0, radius: 22 },
  helisurface: { id: "helisurface", label: "Hélisurface", x: 14, z: 5, radius: 4 },
  solarField: { id: "solarField", label: "Champ solaire", x: -10, z: -7, radius: 5 },
  dune7: { id: "dune7", label: "Dune 7", x: 45, z: -35, radius: 18 },
  sampling: { id: "sampling", label: "Site de prélèvement", x: -40, z: 30, radius: 10 },
};

/**
 * The territory the machines may go over, in metres along x and z: 400 m a side around the camp. A drone flies
 * about 420 m on a battery, so that the places worth a visit, all within 200 m, are out and back in one flight.
 * The ground goes on 100 m past it under the haze, up to the ridges that close the horizon.
 */
export const PLAY_AREA = { minX: -200, maxX: 200, minZ: -200, maxZ: 200 } as const;

/** True when a point of the ground lies in a zone, its edge included. */
export function inZone(zone: Zone, x: number, z: number): boolean {
  return Math.hypot(x - zone.x, z - zone.z) <= zone.radius;
}
