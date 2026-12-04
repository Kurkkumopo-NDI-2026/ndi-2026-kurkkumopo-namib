import { type Zone, type ZoneId, ZONES } from "./zones";

export const SITE_IDS = [
  "belvedere",
  "seep",
  "mouth",
  "acacia",
  "crevasses",
  "summit",
  "arch",
  "wreck",
  "saltPan",
  "cairns",
] as const;
export type SiteId = (typeof SITE_IDS)[number];

/** What a site brings once discovered, besides its points: a real effect on the raid, or nothing more. */
export type SiteEffect =
  /** The mule brings water back from it. */
  | "water"
  /** The mule salvages a spare part from it, once. */
  | "part"
  /** MIRA relays the radio through it: the report goes up faster. */
  | "relay"
  /** A mule that drives across it is damaged. */
  | "hazard"
  | null;

/** A place of the territory worth going to, unknown until the survey drone comes within its radius. */
export interface Site {
  readonly id: SiteId;
  /** Name shown on the map TV and by MIRA. */
  readonly name: string;
  /** Centre, in the frame of the zones, and radius, in metres. */
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** What kind of place it is, in a word for the map list. */
  readonly kind: string;
  /** What MIRA says when the drone discovers it. */
  readonly line: string;
  readonly effect: SiteEffect;
  /** What it brings, in a few words for the map list. */
  readonly brings: string;
}

/**
 * The sites of the territory, spread from 70 m to 200 m of the camp, so that the nearest is a short flight and the
 * farthest takes most of a battery: at 3.5 m/s, from 20 s to 57 s out. Positions fit the relief of `relief.ts`.
 */
export const SITES: Readonly<Record<SiteId, Site>> = {
  belvedere: {
    id: "belvedere",
    name: "Belvédère du canyon",
    x: -60,
    z: -32,
    radius: 14,
    kind: "Point de vue",
    line: "Le canyon s'ouvre sous le drone : vingt mètres de falaise, un lit à sec au fond.",
    effect: null,
    brings: "Vue sur le canyon",
  },
  seep: {
    id: "seep",
    name: "Source du canyon",
    x: -101,
    z: 24,
    radius: 12,
    kind: "Eau",
    line: "Une source suinte au pied de la falaise. La mule peut y remplir ses bidons.",
    effect: "water",
    brings: "Eau, par la mule",
  },
  mouth: {
    id: "mouth",
    name: "Embouchure du canyon",
    x: -114,
    z: 80,
    radius: 16,
    kind: "Passage",
    line: "Le canyon débouche ici sur le pan : c'est l'entrée de la mule vers le lit.",
    effect: null,
    brings: "Accès au lit du canyon",
  },
  acacia: {
    id: "acacia",
    name: "Acacia du lit à sec",
    x: -48,
    z: -108,
    radius: 12,
    kind: "Repère",
    line: "Un acacia mort au milieu du lit : l'eau a coulé ici, il y a longtemps.",
    effect: null,
    brings: "Repère du lit",
  },
  crevasses: {
    id: "crevasses",
    name: "Champ de crevasses",
    x: 80,
    z: -125,
    radius: 30,
    kind: "Danger",
    line: "Une dalle fendue de crevasses étroites et profondes. Danger pour les roues de la mule.",
    effect: "hazard",
    brings: "Danger : abîme la mule",
  },
  summit: {
    id: "summit",
    name: "Sommet de l'inselberg",
    x: 135,
    z: 50,
    radius: 18,
    kind: "Sommet",
    line: "Le point culminant du territoire. Je relaie la radio par le sommet : le rapport partira plus vite.",
    effect: "relay",
    brings: "Relais radio : rapport x2",
  },
  arch: {
    id: "arch",
    name: "Arche de pierre",
    x: 88,
    z: 95,
    radius: 12,
    kind: "Repère",
    line: "Une arche de grès sculptée par le vent, au pied de l'inselberg.",
    effect: null,
    brings: "Repère",
  },
  wreck: {
    id: "wreck",
    name: "Épave du ballon-sonde",
    x: 150,
    z: -40,
    radius: 12,
    kind: "Épave",
    line: "Un ballon-sonde échoué, sa nacelle intacte. La mule peut en récupérer une pièce.",
    effect: "part",
    brings: "Une pièce, par la mule",
  },
  saltPan: {
    id: "saltPan",
    name: "Pan de sel",
    x: -130,
    z: 135,
    radius: 35,
    kind: "Pan",
    line: "Le pan de sel, blanc et plat, où le canyon meurt. Le sol y est sûr.",
    effect: null,
    brings: "Sol plat et sûr",
  },
  cairns: {
    id: "cairns",
    name: "Cairns de l'ancienne piste",
    x: 10,
    z: -165,
    radius: 12,
    kind: "Vestige",
    line: "Des cairns alignés : une ancienne piste de caravanes passait par ici.",
    effect: null,
    brings: "Vestige",
  },
};

/** Where the autopilot may fly to: a zone of the raid or a site of the territory. */
export type Destination = ZoneId | SiteId;

function isSite(id: Destination): id is SiteId {
  return id in SITES;
}

/** The centre and the name of a destination of the autopilot, zone or site. */
export function destination(id: Destination): Pick<Zone, "x" | "z" | "label"> {
  if (isSite(id)) {
    const { x, z, name } = SITES[id];
    return { x, z, label: name };
  }
  return ZONES[id];
}
