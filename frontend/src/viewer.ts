import {
  type Camera,
  type Mesh,
  PerspectiveCamera,
  Raycaster,
  type Scene,
  type ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from "three";
import type { Command } from "./game/commands";
import { type MissionState, startMission } from "./game/state";
import { type Sight, surveyDrone } from "./game/survey";
import { weatherOf } from "./game/weather";
import { buildCockpitScene, facingPose, findScreen, fitScreens, mountDevices, seatPosition } from "./scene/cockpit";
import { aimText, bindControl, type ControlSpec } from "./scene/controlLayout";
import { buildSwitchboard } from "./scene/controls";
import {
  createCrtMaterial,
  DRONE_FEED,
  nextVision,
  showStatic,
  showVision,
  switchStatic,
  TOOL_SCREEN,
  updateCrt,
  type Vision,
  visionLook,
} from "./scene/crt";
import {
  type Gaze,
  gazeAt,
  MAST_EYE,
  MAST_SPOT,
  mastSweep,
  mastTarget,
  mastView,
  type News,
  newsOf,
  onboardView,
  turnMast,
} from "./scene/drone";
import { createFeedOverlay, FEED_SIZE, type FeedText, type Marker } from "./scene/feedOverlay";
import { airborne, sceneHeading } from "./scene/flight";
import { createGlitchPass, setGlitch } from "./scene/glitch";
import { buildHolograms, hologramViewport, spinHolograms } from "./scene/hologram";
import { createLiveMonitor } from "./scene/liveMonitor";
import { buildMapConsole } from "./scene/mapConsole";
import { createMapMonitor } from "./scene/mapMonitor";
import { createMinitel } from "./scene/minitel";
import { buildOutdoor, type Models, pickModel } from "./scene/outdoor";
import { LIVE_SCREENS, SCREEN_LABELS, SCREEN_NAMES, type ScreenName, type Tone, type ToolScreen } from "./scene/screens";
import { heightAt } from "./scene/terrain";
import { createThermal } from "./scene/thermal";
import {
  type FocusState,
  type FocusTarget,
  glitchAmount,
  isSettled,
  moveFocus,
  SEATED,
  shownTarget,
} from "./view/focus";
import {
  type CameraId,
  cameraOfKey,
  canSteer,
  feedKeys,
  feedNotes,
  feedStatus,
  feedTitle,
  mastSubject,
  NEUTRAL,
  type Readings,
  STEER_CODES,
  type StickPosition,
  stickOf,
  surveyCamera,
  telemetry,
} from "./view/feed";
import { discoveryLines } from "./view/discovery";
import { mapAction, panMap, zoomMap } from "./view/mapKeys";
import { MAP_START, type MapView } from "./view/mapShapes";
import { applyLook, droneYaw, GIMBAL, type Look, tiltGimbal } from "./view/look";
import { menuLines, type PilotMenu, pilotAction } from "./view/pilot";
import { pilotTarget, pointerOn } from "./view/pointer";
import { radarShapes } from "./view/radar";

/** Resting head tilt, so that the monitor wall fills the view. */
const HOME_PITCH = 0.1;
/** Keys that pick an option of the open crisis on the Alerts screen, by rank. */
const OPTION_KEYS = ["1", "2", "3"];
/** Real seconds the mast camera looks at what just changed, before it goes back to sweeping the camp. */
const NEWS_SECONDS = 8;
/** The key that takes a photo from the survey drone, by its `KeyboardEvent.code`. */
const PHOTO_CODE = "KeyP";
/** A turn of the mouse smaller than this over a frame, in radians, leaves the drone to its autopilot. */
const TAKEOVER_YAW = 0.02;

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
  /**
   * Draws one frame at a time since start, in seconds, of the mission as it stands. While `quiet`, a question waits
   * for its answer on the Minitel: MIRA keeps what she found and her vigilance check for after it.
   */
  render(seconds: number, mission: MissionState, quiet?: boolean): Frame;
  /**
   * A pointer movement, in pixels. Seated, it turns the head. On the camera of the survey drone, across it turns
   * the drone, sent once per frame, and up and down it tilts the camera. On the map, it moves the map of the camp
   * over the territory. Ignored on any other monitor.
   */
  look(dx: number, dy: number): void;
  /**
   * A turn of the mouse wheel, by its `WheelEvent.deltaY`: on the map, away from the explorer it zooms in on the camp,
   * towards them out on the territory. False when the monitor in view has no use for it.
   */
  zoom(deltaY: number): boolean;
  /** Where the screens last saw a machine, for the autopilot to follow it. */
  readonly sight: Sight;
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
  /**
   * MIRA writes sentences on the Minitel, uppercase without accents, once done with what she was saying, in a tone or
   * the page ink.
   */
  say(sentences: readonly string[], tone?: Tone): void;
  /** MIRA stops short on the Minitel: what she has not finished typing is dropped. */
  hush(): void;
  /** An alert takes the whole Minitel: it is wiped, ALERTE blinks, then MIRA writes the sentences about it. */
  alert(sentences: readonly string[]): void;
  /**
   * A key pressed on the keyboard, by its `KeyboardEvent.key` and `KeyboardEvent.code`. False when the monitor in
   * view has no use for it. The Minitel takes text; the Alerts screen takes 1 to 3 to pick an option of the oldest
   * open crisis; the drone screen takes 1 to 3 to pick a camera, V to change its vision mode, and while the camera
   * of the survey drone is shown, the stick keys and the keys of the autopilot, whose lists take the digits; the map
   * takes T for its scale, the digits and the arrows to pick a site, and Enter to send the mule there.
   */
  type(key: string, code?: string): boolean;
  /** A key released, by its `KeyboardEvent.code`: the stick of the survey drone goes back as the keys are let go. */
  release(code: string): void;
}

/**
 * The seated view of the command post, with the drone feed live on one TV of the monitor wall.
 * The orders given from the cockpit go to `dispatch`, the messages sent to MIRA to `onMessage`, with whether
 * `claims` took on itself the answer to a question MIRA has no scripted answer for.
 */
export function createViewer(
  models: Models,
  renderer: Renderer,
  makeCanvas: () => HTMLCanvasElement,
  dispatch: (command: Command) => void,
  onMessage: (text: string, claimed: boolean) => void,
  claims?: (text: string, scripted: boolean) => boolean,
): Viewer {
  const outdoor = buildOutdoor(models);
  const feed = new WebGLRenderTarget(FEED_SIZE.width, FEED_SIZE.height);
  const feedCamera = new PerspectiveCamera(50, FEED_SIZE.width / FEED_SIZE.height, 0.1, 400);
  outdoor.scene.add(feedCamera);
  const overlay = createFeedOverlay(feedCamera, makeCanvas());
  const thermal = createThermal(outdoor.scene);
  let camera: CameraId = "mast";
  let vision: Vision = "JOUR";
  /** When the camera last changed, for the burst of static of the switch. */
  let switchedAt = -Infinity;
  let mastAim: Gaze = gazeAt(MAST_EYE, mastSweep(0));
  /** What last changed in the camp, looked at by the mast camera until `until`. */
  let news: { readonly about: News; readonly until: number } | null = null;
  /** The survey drone of the last frame: the feed switches once to the camera of a new one. */
  let surveyor: CameraId | null = null;
  /** The stick keys held down, and the stick as last sent. */
  const held = new Set<string>();
  let stick: StickPosition = NEUTRAL;
  /** The turn of the drone by the mouse not sent yet, in radians, and the tilt of the camera of the drones. */
  let yawDue = 0;
  let gimbal: number = GIMBAL.home;
  /** What the map TV shows: its scale and the site picked. */
  let mapView: MapView = MAP_START;
  /** The list of the autopilot open over the feed. */
  let menu: PilotMenu = null;

  const minitel = createMinitel(makeCanvas(), onMessage, claims);
  const monitors = LIVE_SCREENS.map((name) => createLiveMonitor(name, makeCanvas()));
  const tools: [ToolScreen, ShaderMaterial][] = [
    ["Screen_Minitel", createCrtMaterial(minitel.texture, TOOL_SCREEN)],
    ...monitors.map(({ name, texture }): [ToolScreen, ShaderMaterial] => [name, createCrtMaterial(texture, TOOL_SCREEN)]),
  ];
  const droneScreen = createCrtMaterial(feed.texture, DRONE_FEED);
  const map = createMapMonitor(makeCanvas());
  const mapScreen = createCrtMaterial(map.texture, TOOL_SCREEN);
  const screens = [droneScreen, mapScreen, ...tools.map(([, material]) => material)];

  const cockpit = pickModel(models, "cockpit");
  mountDevices(cockpit, (model) => pickModel(models, model));
  fitScreens(cockpit, {
    Screen_Drone: droneScreen,
    ...(Object.fromEntries(tools) as Record<ToolScreen, ShaderMaterial>),
  });
  buildMapConsole(cockpit, mapScreen);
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
  /** The mission as MIRA last told its discoveries: they wait while a question does. */
  let told: MissionState | null = null;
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

  const pick = (next: CameraId): void => {
    if (next !== camera) {
      camera = next;
      switchedAt = now;
      held.clear();
    }
  };

  /** True while the drone screen fills the view on the camera of the survey drone. */
  const steering = (): boolean =>
    focus.to === "Screen_Drone" && isSettled(focus, now) && shown !== null && canSteer(shown, camera);

  /**
   * Sends the stick of the held keys when it changed, or puts it back to neutral and closes the list of the autopilot
   * once it no longer steers.
   */
  const moveStick = (): void => {
    if (!steering()) {
      held.clear();
      menu = null;
    }
    const wanted = stickOf(held);
    if (wanted.thrust !== stick.thrust || wanted.strafe !== stick.strafe || wanted.climb !== stick.climb) {
      stick = wanted;
      dispatch({ type: "steer", ...wanted, yaw: 0 });
    }
  };

  /**
   * Sends the turn of the mouse since the last frame in one order, so that a moving mouse gives at most one order
   * per frame. Under the autopilot, only a deliberate turn takes the stick back.
   */
  const turnDrone = (): void => {
    const yaw = yawDue;
    yawDue = 0;
    const deliberate = shown?.survey.autopilot === null || Math.abs(yaw) >= TAKEOVER_YAW;
    if (yaw !== 0 && deliberate && steering()) {
      dispatch({ type: "steer", ...stick, yaw });
    }
  };

  /** A key of the autopilot: opens or closes its lists, or hands it the drone, the stick back to neutral. */
  const usePilotKey = (code: string): boolean => {
    const mission = steering() ? shown : null;
    const action = mission && pilotAction(menu, code, mission);
    if (!action) {
      return false;
    }
    if (action.kind === "menu") {
      menu = action.menu;
      return true;
    }
    menu = null;
    held.clear();
    stick = NEUTRAL;
    dispatch({ type: "autopilot", autopilot: action.autopilot });
    return true;
  };

  const useDroneKey = (key: string, code: string): boolean => {
    if (code === "KeyV") {
      vision = nextVision(vision);
      return true;
    }
    if (usePilotKey(code)) {
      return true;
    }
    if (code === PHOTO_CODE && steering()) {
      dispatch({ type: "photo" });
      return true;
    }
    const picked = cameraOfKey(key, code);
    if (picked) {
      pick(picked);
      moveStick();
      return true;
    }
    if (!STEER_CODES.includes(code) || !steering()) {
      return false;
    }
    held.add(code);
    moveStick();
    return true;
  };

  const readingsOf = (mission: MissionState): Readings => {
    if (camera === "mast") {
      return { vision, battery: null, heading: mastAim.yaw, speed: 0, height: MAST_EYE[1] - heightAt(...MAST_SPOT) };
    }
    const drone = outdoor.poseOf(camera);
    const height = drone.y - heightAt(drone.x, drone.z);
    return { vision, battery: mission.machines[camera].battery, heading: drone.heading, speed: drone.speed, height };
  };

  const sight: Sight = (id) => {
    const { x, z, heading } = outdoor.poseOf(id);
    return { x, z, heading: sceneHeading(heading) };
  };

  /** The radar inset of the camera of a drone, centred on it; none for the mast. */
  const radarOf = (mission: MissionState) => {
    if (camera === "mast") {
      return [];
    }
    const drone = surveyDrone(mission);
    const altitude = drone?.machine === camera ? drone.altitude : null;
    return radarShapes(mission, { ...outdoor.steadyOf(camera), machine: camera, altitude }, outdoor.poseOf);
  };

  /** The pointer at the target of the survey drone, on its own camera only, as the feed camera now looks. */
  const markerOf = (mission: MissionState): Marker | null => {
    const drone = surveyDrone(mission);
    const target = drone?.machine === camera ? pilotTarget(mission, sight) : null;
    if (!drone || !target) {
      return null;
    }
    feedCamera.updateMatrixWorld();
    const point = new Vector3(target.x, heightAt(target.x, target.z), target.z);
    const behind = point.clone().applyMatrix4(feedCamera.matrixWorldInverse).z > 0;
    point.project(feedCamera);
    const distance = Math.round(Math.hypot(target.x - drone.x, target.z - drone.z));
    const pointer = pointerOn(point.x, point.y, behind, FEED_SIZE.width, FEED_SIZE.height);
    return { ...pointer, label: `${target.label} · ${distance} M` };
  };

  const filmFeed = (seconds: number, elapsed: number, mission: MissionState): void => {
    const recent = news && seconds < news.until ? news.about : null;
    const target = mastTarget(recent, outdoor.poseOf, seconds);
    mastAim = turnMast(mastAim, gazeAt(MAST_EYE, target), elapsed);
    const view = camera === "mast" ? mastView(mastAim) : onboardView(outdoor.steadyOf(camera), gimbal);
    feedCamera.position.copy(view.position);
    feedCamera.quaternion.copy(view.quaternion);
    const flying = camera !== "mast" && airborne(outdoor.poseOf(camera));
    const text: FeedText = {
      title: feedTitle(mission, camera, mastSubject(recent), flying),
      status: feedStatus(mission, camera, flying),
      notes: feedNotes(mission, camera),
      keys: feedKeys(camera, vision, canSteer(mission, camera), menu),
      readings: telemetry(readingsOf(mission)),
      menu: menuLines(menu, mission),
    };
    overlay.show(text, radarOf(mission), markerOf(mission));
    showStatic(droneScreen, switchStatic(seconds - switchedAt));
    showVision(droneScreen, visionLook(vision, weatherOf(mission).sunlight));
    thermal.show(vision === "INFRAROUGE", mission);
  };

  /** A key on the map TV: the scale, the site picked, or the mule sent there. */
  const useMapKey = (code: string): boolean => {
    const action = shown && mapAction(mapView, code, shown);
    if (!action) {
      return false;
    }
    mapView = action.view;
    if (action.command) {
      dispatch(action.command);
    }
    return true;
  };

  /** True while the map fills the view, settled. */
  const onMap = (): boolean => focus.to === "Screen_Map" && isSettled(focus, now);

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
      } else if (steering()) {
        yawDue += droneYaw(dx);
        gimbal = tiltGimbal(gimbal, dy);
      } else if (onMap()) {
        mapView = panMap(mapView, dx, dy);
      }
    },
    zoom(deltaY) {
      if (!onMap() || deltaY === 0) {
        return false;
      }
      mapView = zoomMap(mapView, deltaY < 0);
      return true;
    },
    sight,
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
      moveStick();
    },
    focusOn(screen) {
      focus = { from: screen, to: screen, since: -Infinity };
    },
    say(sentences, tone) {
      minitel.say(sentences, now, tone);
    },
    hush() {
      minitel.hush(now);
    },
    alert(sentences) {
      minitel.alert(sentences, now);
    },
    type(key, code = "") {
      if (!isSettled(focus, now)) {
        return false;
      }
      if (focus.to === "Screen_Alerts") {
        return choose(key);
      }
      if (focus.to === "Screen_Drone") {
        return useDroneKey(key, code);
      }
      if (focus.to === "Screen_Map") {
        return useMapKey(code);
      }
      return focus.to === "Screen_Minitel" && minitel.press(key, now, lastMission);
    },
    release(code) {
      held.delete(code);
      moveStick();
    },
    resize(newWidth, newHeight) {
      width = newWidth;
      height = newHeight;
      renderer.setSize(width, height);
      broken.setSize(width, height);
      eye.aspect = width / height;
      eye.updateProjectionMatrix();
    },
    render(seconds, mission, quiet = false) {
      const elapsed = Math.max(0, seconds - now);
      now = seconds;
      lastMission = mission;
      const change = shown && newsOf(shown, mission);
      const found = told && !quiet ? discoveryLines(told, mission) : [];
      if (found.length > 0) {
        minitel.say(found, now);
      }
      told = quiet ? told : mission;
      if (change) {
        news = { about: change, until: seconds + NEWS_SECONDS };
      }
      shown = mission;
      const flown = surveyCamera(mission);
      if (flown && flown !== surveyor) {
        pick(flown);
      }
      surveyor = flown;
      moveStick();
      turnDrone();
      const focused = shownTarget(focus, now);
      placeEye(focused);
      const seated = focused === null && isSettled(focus, now);
      const glitch = glitchAmount(focus, now);

      outdoor.animate(seconds, mission);
      map.update(mission, outdoor.poseOf, mapView);
      filmFeed(seconds, elapsed, mission);
      spinHolograms(holograms, seconds);
      minitel.update(seconds, quiet);
      for (const monitor of monitors) {
        monitor.update(mission);
      }
      board.show(mission, seconds);
      for (const screen of screens) {
        updateCrt(screen, seconds);
      }

      renderer.setRenderTarget(feed);
      renderer.render(outdoor.scene, feedCamera);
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
