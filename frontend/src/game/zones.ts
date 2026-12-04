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

/**
 * The places of the raid, in the frame of the outdoor scene. The sand there spans 420 m a side
 * and the fog of the drone feed starts 90 m from the camera: everything stays well inside both.
 */
export const ZONES: Readonly<Record<ZoneId, Zone>> = {
  camp: { id: "camp", label: "Camp", x: 0, z: 0, radius: 22 },
  helisurface: { id: "helisurface", label: "Hélisurface", x: 14, z: 5, radius: 4 },
  solarField: { id: "solarField", label: "Champ solaire", x: -10, z: -7, radius: 5 },
  dune7: { id: "dune7", label: "Dune 7", x: 45, z: -35, radius: 18 },
  sampling: { id: "sampling", label: "Site de prélèvement", x: -40, z: 30, radius: 10 },
};

/** Where the machines may go, in metres along x and z: 90 m short of the edge of the sand. */
export const PLAY_AREA = { minX: -120, maxX: 120, minZ: -120, maxZ: 120 } as const;

/** True when a point of the ground lies in a zone, its edge included. */
export function inZone(zone: Zone, x: number, z: number): boolean {
  return Math.hypot(x - zone.x, z - zone.z) <= zone.radius;
}
