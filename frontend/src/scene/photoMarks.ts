import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, TorusGeometry } from "three";
import type { MissionState } from "../game/state";
import { canyonViews, CANYON_VIEWS, PHOTO_RANGE } from "../game/survey";
import { heightAt } from "./terrain";

/** Colour of the beacons, bright against the sand and the sky. */
const BEACON = 0xff7a1a;
/** A beam of light stands over each view, tall enough to be seen from the camp. */
const BEAM = { radius: 0.9, height: 45, opacity: 0.6 } as const;
/** A ring on the ground shows how near the drone must come for the photo. */
const RING = { tube: 0.45, lift: 1.2 } as const;

/** The beacons of the views of the canyon, and what shows them. */
export interface PhotoMarks {
  readonly group: Group;
  /** Shows a beacon over each view left to photograph, on the day of the survey while it is not done. */
  show(mission: MissionState): void;
}

function beacon(x: number, z: number, name: string): Group {
  // Seen through the dust of the fog as well: a beacon that fades is of no use.
  const light = new MeshBasicMaterial({ color: BEACON, transparent: true, opacity: BEAM.opacity, fog: false, depthWrite: false });
  const beam = new Mesh(new CylinderGeometry(BEAM.radius, BEAM.radius, BEAM.height, 10, 1, true), light);
  beam.position.y = BEAM.height / 2;
  const ring = new Mesh(new TorusGeometry(PHOTO_RANGE, RING.tube, 6, 48), light);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = RING.lift;
  const mark = new Group();
  mark.name = name;
  mark.add(beam, ring);
  mark.position.set(x, heightAt(x, z), z);
  return mark;
}

/** True on the day of the survey, until the canyon is mapped. */
function surveying({ objectives, day }: MissionState): boolean {
  return objectives.some((objective) => objective.id === "survey" && objective.day === day && !objective.done);
}

/** Builds a beacon over each view of the canyon: what the drone has to photograph, in plain sight. */
export function buildPhotoMarks(): PhotoMarks {
  const group = new Group();
  group.name = "PhotoMarks";
  const marks = CANYON_VIEWS.map(({ x, z, site }) => beacon(x, z, `photo-${site}`));
  group.add(...marks);
  return {
    group,
    show(mission) {
      const on = surveying(mission);
      canyonViews(mission).forEach(({ shot }, rank) => {
        marks[rank].visible = on && !shot;
      });
    },
  };
}
