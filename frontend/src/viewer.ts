import {
  type Camera,
  type Mesh,
  PerspectiveCamera,
  Raycaster,
  type Scene,
  type ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
} from "three";
import type { Command } from "./game/commands";
import { type MissionState, startMission } from "./game/state";
import { buildCockpitScene, facingPose, findScreen, fitScreens, mountDevices, seatPosition } from "./scene/cockpit";
import { aimText, bindControl, type ControlSpec } from "./scene/controlLayout";
import { buildSwitchboard } from "./scene/controls";
import { createCrtMaterial, DRONE_FEED, TOOL_SCREEN, updateCrt } from "./scene/crt";
import { flyDrone } from "./scene/drone";
import { createGlitchPass, setGlitch } from "./scene/glitch";
import { buildHolograms, hologramViewport, spinHolograms } from "./scene/hologram";
import { createLiveMonitor } from "./scene/liveMonitor";
import { createMinitel } from "./scene/minitel";
import { animateOutdoor, buildOutdoor, type Models, pickModel } from "./scene/outdoor";
import { LIVE_SCREENS, SCREEN_LABELS, SCREEN_NAMES, type ScreenName, type ToolScreen } from "./scene/screens";
import {
  type FocusState,
  type FocusTarget,
  glitchAmount,
  isSettled,
  moveFocus,
  SEATED,
  shownTarget,
} from "./view/focus";
import { applyLook, type Look } from "./view/look";

/** The drone feed fills a 4:3 TV tube. */
const FEED_WIDTH = 768;
const FEED_HEIGHT = 576;
/** Resting head tilt, so that the monitor wall fills the view. */
const HOME_PITCH = 0.1;
/** Keys that pick an option of the open crisis on the Alerts screen, by rank. */
const OPTION_KEYS = ["1", "2", "3"];

/** The part of the WebGL renderer the viewer draws with. */
export interface Renderer {
  autoClear: boolean;
  setSize(width: number, height: number): void;
  setRenderTarget(target: WebGLRenderTarget | null): void;
  render(scene: Scene, camera: Camera): void;
  setViewport(x: number, y: number, width: number, height: number): void;
  clearDepth(): void;
}

/** What the page needs to know about the frame just drawn. */
export interface Frame {
  /** How broken the picture is while the view changes, from 0 to 1. */
  readonly glitch: number;
  /** The monitor filling the view, or `null` when seated. */
  readonly focused: FocusTarget;
  /**
   * What is under the centre of the view, when seated: the name of a monitor, or the name of a control and what a
   * click on it does. Empty otherwise.
   */
  readonly aim: string;
}

/** What lies under a point of the seated view: a monitor, a control of the switchboard, or nothing. */
type Aim = { readonly screen: ScreenName } | { readonly control: ControlSpec } | null;

function aimLabel(aim: Aim, mission: MissionState): string {
  if (aim === null) {
    return "";
  }
  return "screen" in aim ? SCREEN_LABELS[aim.screen] : aimText(bindControl(aim.control.target, mission));
}

export interface Viewer {
  /** Draws one frame at a time since start, in seconds, of the mission as it stands. */
  render(seconds: number, mission: MissionState): Frame;
  /** Turns the head by a pointer movement, in pixels. Ignored while a monitor fills the view. */
  look(dx: number, dy: number): void;
  resize(width: number, height: number): void;
  /**
   * A click at a point of the view, from -1 to 1 on both axes with y up.
   * Seated, it works the control under that point, or else opens the monitor there. On a monitor, it goes back
   * to the seat.
   */
  click(x: number, y: number): void;
  /** Goes back to the seat. */
  leave(): void;
  /** Fills the view with a monitor at once, without the glitch of a move. */
  focusOn(screen: ScreenName): void;
  /** MIRA writes sentences on the Minitel, uppercase without accents, once done with what she was saying. */
  say(sentences: readonly string[]): void;
  /**
   * A key typed on the keyboard, by its `KeyboardEvent.key`. False when the monitor in view has no use for it.
   * The Minitel takes text; the Alerts screen takes 1 to 3 to pick an option of the oldest open crisis.
   */
  type(key: string): boolean;
}

/**
 * The seated view of the command post, with the drone feed live on one TV of the monitor wall.
 * The orders given from the cockpit go to `dispatch`, the messages sent to MIRA to `onMessage`.
 */
export function createViewer(
  models: Models,
  renderer: Renderer,
  makeCanvas: () => HTMLCanvasElement,
  dispatch: (command: Command) => void,
  onMessage: (text: string) => void,
): Viewer {
  const outdoor = buildOutdoor(models);
  const feed = new WebGLRenderTarget(FEED_WIDTH, FEED_HEIGHT);
  const drone = new PerspectiveCamera(50, FEED_WIDTH / FEED_HEIGHT, 1, 400);

  const minitel = createMinitel(makeCanvas(), onMessage);
  const monitors = LIVE_SCREENS.map((name) => createLiveMonitor(name, makeCanvas()));
  const tools: [ToolScreen, ShaderMaterial][] = [
    ["Screen_Minitel", createCrtMaterial(minitel.texture, TOOL_SCREEN)],
    ...monitors.map(({ name, texture }): [ToolScreen, ShaderMaterial] => [name, createCrtMaterial(texture, TOOL_SCREEN)]),
  ];
  const droneScreen = createCrtMaterial(feed.texture, DRONE_FEED);
  const screens = [droneScreen, ...tools.map(([, material]) => material)];

  const cockpit = pickModel(models, "cockpit");
  mountDevices(cockpit, (model) => pickModel(models, model));
  fitScreens(cockpit, {
    Screen_Drone: droneScreen,
    ...(Object.fromEntries(tools) as Record<ToolScreen, ShaderMaterial>),
  });
  const board = buildSwitchboard(cockpit, makeCanvas);
  const room = buildCockpitScene(cockpit);
  const glasses = SCREEN_NAMES.map((name) => findScreen(cockpit, name));
  const aimables = [...glasses, board.root];
  const seat = seatPosition(cockpit);
  const eye = new PerspectiveCamera(58, 1, 0.05, 30);
  eye.rotation.order = "YXZ";

  const holograms = buildHolograms(models);
  const broken = new WebGLRenderTarget(1, 1);
  const glitchPass = createGlitchPass(broken.texture);
  const ray = new Raycaster();
  let look: Look = { yaw: 0, pitch: 0 };
  let focus: FocusState = SEATED;
  let now = 0;
  /** The mission as last given: what MIRA answers from. */
  let lastMission = startMission(0);
  /** The mission as last drawn: what the player sees when clicking. */
  let shown: MissionState | null = null;
  let width = 1;
  let height = 1;

  const placeEye = (target: FocusTarget): void => {
    if (target === null) {
      eye.position.copy(seat);
      eye.rotation.set(look.pitch + HOME_PITCH, look.yaw, 0);
      return;
    }
    const pose = facingPose(glasses[SCREEN_NAMES.indexOf(target)], eye.fov, eye.aspect);
    eye.position.copy(pose.position);
    eye.quaternion.copy(pose.quaternion);
  };

  const aimAt = (x: number, y: number): Aim => {
    eye.updateMatrixWorld();
    ray.setFromCamera(new Vector2(x, y), eye);
    const hit = ray.intersectObjects(aimables, true).at(0)?.object;
    if (!hit) {
      return null;
    }
    const control = board.controlOf(hit);
    if (control) {
      return { control };
    }
    return glasses.includes(hit as Mesh) ? { screen: hit.name as ScreenName } : null;
  };

  const work = (control: ControlSpec): void => {
    if (shown) {
      dispatch(bindControl(control.target, shown).order);
    }
  };

  const choose = (key: string): boolean => {
    const crisis = shown?.crises[0];
    const option = OPTION_KEYS.indexOf(key);
    if (!crisis || option < 0 || option >= crisis.options.length) {
      return false;
    }
    dispatch({ type: "choose", crisis: crisis.id, option });
    return true;
  };

  placeEye(null);

  return {
    look(dx, dy) {
      if (focus.to === null) {
        look = applyLook(look, dx, dy);
      }
    },
    click(x, y) {
      if (!isSettled(focus, now)) {
        return;
      }
      if (focus.to !== null) {
        focus = moveFocus(focus, null, now);
        return;
      }
      const aim = aimAt(x, y);
      if (aim && "control" in aim) {
        work(aim.control);
        return;
      }
      focus = moveFocus(focus, aim?.screen ?? null, now);
    },
    leave() {
      focus = moveFocus(focus, null, now);
    },
    focusOn(screen) {
      focus = { from: screen, to: screen, since: -Infinity };
    },
    say(sentences) {
      minitel.say(sentences, now);
    },
    type(key) {
      if (!isSettled(focus, now)) {
        return false;
      }
      if (focus.to === "Screen_Alerts") {
        return choose(key);
      }
      return focus.to === "Screen_Minitel" && minitel.press(key, now, lastMission);
    },
    resize(newWidth, newHeight) {
      width = newWidth;
      height = newHeight;
      renderer.setSize(width, height);
      broken.setSize(width, height);
      eye.aspect = width / height;
      eye.updateProjectionMatrix();
    },
    render(seconds, mission) {
      now = seconds;
      lastMission = mission;
      shown = mission;
      const focused = shownTarget(focus, now);
      placeEye(focused);
      const seated = focused === null && isSettled(focus, now);
      const glitch = glitchAmount(focus, now);

      animateOutdoor(outdoor, seconds);
      flyDrone(drone, seconds);
      spinHolograms(holograms, seconds);
      minitel.update(seconds);
      for (const monitor of monitors) {
        monitor.update(mission);
      }
      board.show(mission, seconds);
      for (const screen of screens) {
        updateCrt(screen, seconds);
      }

      renderer.setRenderTarget(feed);
      renderer.render(outdoor.scene, drone);
      renderer.setRenderTarget(glitch > 0 ? broken : null);
      renderer.setViewport(0, 0, width, height);
      renderer.render(room, eye);

      if (glitch > 0) {
        setGlitch(glitchPass, glitch, seconds);
        renderer.setRenderTarget(null);
        renderer.render(glitchPass.scene, glitchPass.camera);
      } else if (focused === null) {
        const corner = hologramViewport(height);
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.setViewport(corner.x, corner.y, corner.width, corner.height);
        renderer.render(holograms.scene, holograms.camera);
        renderer.autoClear = true;
      }
      return { glitch, focused, aim: seated ? aimLabel(aimAt(0, 0), mission) : "" };
    },
  };
}
