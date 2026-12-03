import {
  type Camera,
  PerspectiveCamera,
  type Scene,
  type ShaderMaterial,
  WebGLRenderTarget,
} from "three";
import { buildCockpitScene, fitScreens, seatPosition } from "./scene/cockpit";
import { createCrtMaterial, DRONE_FEED, TOOL_SCREEN, updateCrt } from "./scene/crt";
import { flyDrone } from "./scene/drone";
import { buildHolograms, hologramViewport, spinHolograms } from "./scene/hologram";
import { animateOutdoor, buildOutdoor, type Models, pickModel } from "./scene/outdoor";
import { createPageTexture, SCREEN_PAGES, type ToolScreen } from "./scene/screens";
import { applyLook, type Look } from "./view/look";

const FEED_WIDTH = 1024;
const FEED_HEIGHT = 576;
/** Resting head tilt, so that the monitor wall fills the view. */
const HOME_PITCH = 0.1;

/** The part of the WebGL renderer the viewer draws with. */
export interface Renderer {
  autoClear: boolean;
  setSize(width: number, height: number): void;
  setRenderTarget(target: WebGLRenderTarget | null): void;
  render(scene: Scene, camera: Camera): void;
  setViewport(x: number, y: number, width: number, height: number): void;
  clearDepth(): void;
}

export interface Viewer {
  /** Draws one frame at a time since start, in seconds. */
  render(seconds: number): void;
  /** Turns the head by a pointer movement, in pixels. */
  look(dx: number, dy: number): void;
  resize(width: number, height: number): void;
}

/** The seated view of the command post, with the drone feed live on the main monitor. */
export function createViewer(models: Models, renderer: Renderer, makeCanvas: () => HTMLCanvasElement): Viewer {
  const outdoor = buildOutdoor(models);
  const feed = new WebGLRenderTarget(FEED_WIDTH, FEED_HEIGHT);
  const drone = new PerspectiveCamera(50, FEED_WIDTH / FEED_HEIGHT, 1, 400);

  const tools = Object.entries(SCREEN_PAGES).map(([name, page]): [ToolScreen, ShaderMaterial] => [
    name as ToolScreen,
    createCrtMaterial(createPageTexture(page, makeCanvas()), TOOL_SCREEN),
  ]);
  const droneScreen = createCrtMaterial(feed.texture, DRONE_FEED);
  const screens = [droneScreen, ...tools.map(([, material]) => material)];

  const cockpit = pickModel(models, "cockpit");
  fitScreens(cockpit, {
    Screen_Drone: droneScreen,
    ...(Object.fromEntries(tools) as Record<ToolScreen, ShaderMaterial>),
  });
  const room = buildCockpitScene(cockpit);
  const eye = new PerspectiveCamera(58, 1, 0.05, 30);
  eye.position.copy(seatPosition(cockpit));
  eye.rotation.order = "YXZ";
  eye.rotation.x = HOME_PITCH;

  const holograms = buildHolograms(models);
  let look: Look = { yaw: 0, pitch: 0 };
  let width = 1;
  let height = 1;

  return {
    look(dx, dy) {
      look = applyLook(look, dx, dy);
      eye.rotation.set(look.pitch + HOME_PITCH, look.yaw, 0);
    },
    resize(newWidth, newHeight) {
      width = newWidth;
      height = newHeight;
      renderer.setSize(width, height);
      eye.aspect = width / height;
      eye.updateProjectionMatrix();
    },
    render(seconds) {
      animateOutdoor(outdoor, seconds);
      flyDrone(drone, seconds);
      spinHolograms(holograms, seconds);
      for (const screen of screens) {
        updateCrt(screen, seconds);
      }

      renderer.setRenderTarget(feed);
      renderer.render(outdoor.scene, drone);
      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, width, height);
      renderer.render(room, eye);

      const corner = hologramViewport(height);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.setViewport(corner.x, corner.y, corner.width, corner.height);
      renderer.render(holograms.scene, holograms.camera);
      renderer.autoClear = true;
    },
  };
}
