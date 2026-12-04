import { BoxGeometry, Group, type Material, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, Vector3 } from "three";
import { findNode, seatPosition } from "./cockpit";

/** The console stands on the desk, the top of which the Minitel mount marks. */
const MOUNT = "Mount_Minitel";
/**
 * Where it stands from the Minitel, in metres: left of the power panel of the switchboard and a little behind it,
 * clear of the gear on the desk, and in the line of sight of no TV of the wall.
 */
const PLACE = { x: -1.05, z: -0.17 } as const;
/** The tube shows a 4:3 picture, about as wide as a TV of the wall. */
const GLASS = { width: 0.56, height: 0.42 } as const;
/** Width of the housing around the glass. */
const RIM = 0.03;
/** The screen leans back on its stand, so that it faces the eyes of the seated player. */
const TILT = 0.22;
const FOOT_HEIGHT = 0.025;
const NECK_HEIGHT = 0.06;

const housing = new MeshStandardMaterial({ color: 0x14171a, roughness: 0.8 });
const stand = new MeshStandardMaterial({ color: 0x2b3036, roughness: 0.7, metalness: 0.4 });

function box(width: number, height: number, depth: number, material: Material, y: number, z = 0): Mesh {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), material);
  mesh.position.set(0, y, z);
  return mesh;
}

/**
 * The glass, its picture coordinates running top down as on the glass of the TV models: the tube shader turns
 * them back, so that the canvas shows upright.
 */
function uprightPlane(): PlaneGeometry {
  const plane = new PlaneGeometry(GLASS.width, GLASS.height);
  const uv = plane.getAttribute("uv");
  for (let i = 0; i < uv.count; i += 1) {
    uv.setY(i, 1 - uv.getY(i));
  }
  return plane;
}

/**
 * Builds the map console on the desk, left of the player, turned towards the seat, and gives back its glass,
 * named `Screen_Map` as the monitors of the wall are named, with the picture on it.
 */
export function buildMapConsole(cockpit: Object3D, picture: Material): Mesh {
  const mount = findNode(cockpit, MOUNT);
  const root = new Group();
  root.name = "MapConsole";
  root.position.set(PLACE.x, 0, PLACE.z);
  mount.add(root);
  const seat = seatPosition(cockpit);
  const place = root.getWorldPosition(new Vector3());
  root.rotation.y = Math.atan2(seat.x - place.x, seat.z - place.z);

  const head = new Group();
  head.position.set(0, FOOT_HEIGHT + NECK_HEIGHT + GLASS.height / 2 + RIM, 0);
  head.rotation.x = -TILT;
  const glass = new Mesh(uprightPlane(), picture);
  glass.name = "Screen_Map";
  glass.position.z = 0.001;
  head.add(box(GLASS.width + 2 * RIM, GLASS.height + 2 * RIM, 0.07, housing, 0, -0.035), glass);
  root.add(
    box(0.3, FOOT_HEIGHT, 0.2, stand, FOOT_HEIGHT / 2),
    box(0.06, NECK_HEIGHT + RIM, 0.04, stand, FOOT_HEIGHT + (NECK_HEIGHT + RIM) / 2, -0.05),
    head,
  );
  return glass;
}
