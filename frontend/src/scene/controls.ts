import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
} from "three";
import type { MissionState } from "../game/state";
import { findNode } from "./cockpit";
import { bindControl, CONTROLS, type ControlKind, type ControlSpec, type Lamp } from "./controlLayout";
import { type Pen, penOf } from "./screens";

/** The board stands on the desk either side of the Minitel, a reach away from the seat. */
const MOUNT = "Mount_Minitel";
/** Centre of each panel off the Minitel, and how far its front edge stands towards the seat, in metres. */
const PANEL_SPREAD = 0.45;
const PANEL_FRONT = 0.08;
const PANEL = { width: 0.5, depth: 0.3, height: 0.14 } as const;
/** Each panel leans towards the seat, so that it reads from it. Its back edge then rests on the desk. */
const TILT = 0.35;
/** Height of the face of a panel above its front edge. */
const FACE = 0.03;

/** Seconds for a control to swing from one position to the other. */
const TRAVEL_SECONDS = 0.18;
const LEVER_THROW = 0.6;
const BUTTON_TOP = 0.01;
const BUTTON_PRESS = 0.007;
/** A push button lights up while engaged: a machine out, the generator running. */
const BUTTON_GLOW = 0.55;

/** Eight controls in all: each one is drawn larger than life, so that it reads and aims easily from the seat. */
const CONTROL_SCALE = 1.5;
/** Lamps sit behind the control, plates in front of it. */
const LAMP_Z = -0.055;
const LAMP_RADIUS = 0.011;
const PLATE_Z = 0.056;
/** A plate is as wide as the columns of controls allow, and painted large enough to stay sharp from the seat. */
const PLATE = { width: 0.17, depth: 0.036, pixels: 512, height: 108 } as const;
/** Plates are read at a low angle: this keeps their text from smearing. */
const PLATE_ANISOTROPY = 8;

const LAMP_COLOURS: Readonly<Record<Lamp, number>> = { green: 0x35ff6a, amber: 0xffa21f, red: 0xff2a2a, off: 0x000000 };

const steel = new MeshStandardMaterial({ color: 0x2b3036, roughness: 0.7, metalness: 0.4 });
const bezel = new MeshStandardMaterial({ color: 0x14171a, roughness: 0.8 });
const chrome = new MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.25, metalness: 0.9 });
const knob = new MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5 });
const red = new MeshStandardMaterial({ color: 0xb3201c, roughness: 0.5 });
const cap = new MeshStandardMaterial({ color: 0xd9d4c3, roughness: 0.6 });

function box(width: number, height: number, depth: number, material: MeshStandardMaterial, y = height / 2): Mesh {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), material);
  mesh.position.y = y;
  return mesh;
}

/** A handle on a pivot at the face of the panel. */
function handle(...parts: Mesh[]): Group {
  const pivot = new Group();
  pivot.add(...parts);
  return pivot;
}

/** The part of each kind of control that moves. */
const BUILD_MOVING: Readonly<Record<ControlKind, () => Object3D>> = {
  lever: () => {
    const ball = new Mesh(new SphereGeometry(0.016, 12, 8), knob);
    ball.position.y = 0.09;
    return handle(box(0.012, 0.09, 0.012, chrome), ball);
  },
  brake: () => handle(box(0.014, 0.08, 0.014, red), box(0.06, 0.016, 0.016, red, 0.08)),
  button: () => {
    const top = new Mesh(new CylinderGeometry(0.018, 0.018, 0.014, 16), cap.clone());
    top.position.y = BUTTON_TOP;
    return top;
  },
};

/** How each kind of control stands for an amount from 0 (off) to 1 (on): up, pulled, pushed in and lit. */
const POSES: Readonly<Record<ControlKind, (moving: Object3D, amount: number) => void>> = {
  lever: (moving, amount) => moving.rotation.set(LEVER_THROW * (1 - 2 * amount), 0, 0),
  brake: (moving, amount) => moving.rotation.set(LEVER_THROW * (2 * amount - 1), 0, 0),
  button: (moving, amount) => {
    moving.position.setY(BUTTON_TOP - BUTTON_PRESS * amount);
    ((moving as Mesh).material as MeshStandardMaterial).emissive.setScalar(BUTTON_GLOW * amount);
  },
};

/** Depth of the bezel under a control, short enough to end before its plate: a longer one hides the word. */
const BEZEL_DEPTH = 0.045;

/** Moves a position from 0 to 1 towards its target by at most a step. */
export function approach(from: number, to: number, step: number): number {
  return from < to ? Math.min(to, from + step) : Math.max(to, from - step);
}

function ease(value: number): number {
  return value * value * (3 - 2 * value);
}

export type PlatePen = Pen & Pick<CanvasRenderingContext2D, "textAlign">;

/** Paints the short word of a control on a plate. */
export function paintPlate(pen: PlatePen, word: string): void {
  pen.fillStyle = "#f4efdc";
  pen.fillRect(0, 0, PLATE.pixels, PLATE.height);
  pen.fillStyle = "#0b0d0e";
  pen.font = "bold 72px sans-serif";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillText(word, PLATE.pixels / 2, PLATE.height / 2, PLATE.pixels - 32);
}

function plate(word: string, canvas: HTMLCanvasElement): Mesh {
  canvas.width = PLATE.pixels;
  canvas.height = PLATE.height;
  paintPlate(penOf(canvas) as PlatePen, word);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = PLATE_ANISOTROPY;
  const mesh = new Mesh(new PlaneGeometry(PLATE.width, PLATE.depth), new MeshBasicMaterial({ map: texture }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.001, PLATE_Z);
  return mesh;
}

interface Part {
  readonly spec: ControlSpec;
  readonly moving: Object3D;
  readonly lamp: MeshStandardMaterial;
  /** Where the control stands, from 0 (off) to 1 (on). */
  travel: number;
}

function buildControl(spec: ControlSpec, canvas: HTMLCanvasElement): { group: Group; part: Part } {
  const group = new Group();
  group.name = spec.name;
  group.position.set(spec.x, 0, spec.z);
  const lamp = new MeshStandardMaterial({ color: 0x222222, emissiveIntensity: 2.5 });
  const bulb = new Mesh(new SphereGeometry(LAMP_RADIUS, 12, 8), lamp);
  bulb.position.z = LAMP_Z;
  const moving = BUILD_MOVING[spec.kind]();
  moving.scale.setScalar(CONTROL_SCALE);
  const base = box(0.04, 0.006, BEZEL_DEPTH, bezel);
  base.scale.setScalar(CONTROL_SCALE);
  group.add(base, bulb, moving, plate(spec.plate, canvas));
  return { group, part: { spec, moving, lamp, travel: 0 } };
}

function buildPanel(side: -1 | 1): { panel: Group; face: Group } {
  const panel = new Group();
  panel.name = side < 0 ? "Switchboard_Power" : "Switchboard_Camp";
  panel.position.set(side * PANEL_SPREAD, 0, PANEL_FRONT);
  panel.rotation.x = TILT;
  const face = new Group();
  face.position.set(0, FACE, -PANEL.depth / 2);
  face.add(box(PANEL.width, PANEL.height, PANEL.depth, steel, -PANEL.height / 2));
  panel.add(face);
  return { panel, face };
}

export interface Switchboard {
  readonly root: Group;
  /** Shows the mission on every control: positions ease into place, lamps light at once. */
  show(mission: MissionState, seconds: number): void;
  /** The control a part of the board belongs to, or null for the panels themselves. */
  controlOf(object: Object3D): ControlSpec | null;
}

/** Builds the switchboard of the cockpit and sets it on the desk, either side of the Minitel. */
export function buildSwitchboard(cockpit: Object3D, makeCanvas: () => HTMLCanvasElement): Switchboard {
  const root = new Group();
  root.name = "Switchboard";
  const left = buildPanel(-1);
  const right = buildPanel(1);
  root.add(left.panel, right.panel);
  findNode(cockpit, MOUNT).add(root);

  const owners = new Map<Object3D, ControlSpec>();
  const parts = CONTROLS.map((spec) => {
    const { group, part } = buildControl(spec, makeCanvas());
    (spec.side < 0 ? left : right).face.add(group);
    group.traverse((object) => owners.set(object, spec));
    return part;
  });
  let last = -Infinity;

  return {
    root,
    show(mission, seconds) {
      const step = Math.max(0, seconds - last) / TRAVEL_SECONDS;
      last = seconds;
      for (const part of parts) {
        const binding = bindControl(part.spec.target, mission);
        part.travel = approach(part.travel, binding.on ? 1 : 0, step);
        POSES[part.spec.kind](part.moving, ease(part.travel));
        part.lamp.emissive.setHex(LAMP_COLOURS[binding.lamp]);
      }
    },
    controlOf: (object) => owners.get(object) ?? null,
  };
}
