import "./style.css";
import { WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MODEL_NAMES, modelUrl } from "./scene/assets";
import { HUD_FIELDS, hudReadouts, missionMinute } from "./view/hud";
import { createViewer } from "./viewer";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const loader = new GLTFLoader();
const loaded = await Promise.all(
  MODEL_NAMES.map(async (name) => [name, (await loader.loadAsync(modelUrl(name))).scene] as const),
);
const viewer = createViewer(new Map(loaded), renderer, () => document.createElement("canvas"));

const fit = (): void => viewer.resize(window.innerWidth, window.innerHeight);
window.addEventListener("resize", fit);
fit();

canvas.addEventListener("click", () => {
  canvas.requestPointerLock();
});
document.addEventListener("pointerlockchange", () => {
  document.body.classList.toggle("looking", document.pointerLockElement === canvas);
});
document.addEventListener("pointermove", (event) => {
  if (document.pointerLockElement === canvas || event.pointerType === "touch") {
    viewer.look(event.movementX, event.movementY);
  }
});

const readouts = HUD_FIELDS.map((field) => [field, document.querySelector(`[data-hud="${field}"]`)!] as const);
const frame = (milliseconds: number): void => {
  const seconds = milliseconds / 1000;
  viewer.render(seconds);
  const texts = hudReadouts(missionMinute(seconds));
  for (const [field, element] of readouts) {
    element.textContent = texts[field];
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
