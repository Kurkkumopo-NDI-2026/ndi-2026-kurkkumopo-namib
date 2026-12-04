import type { MachineId } from "../game/state";
import { canyonViews, surveyDrone } from "../game/survey";
import type { FeedText } from "../scene/feedOverlay";
import { gazeAt, MAST_EYE, MAST_SPOT, mastSweep } from "../scene/drone";
import { canSteer, feedKeys, feedNotes, feedStatus, feedTitle, mastSubject, telemetry } from "../view/feed";
import { menuLines } from "../view/pilot";
import type { Canvas } from "./canvas";
import { drawFeedText } from "./feed";
import type { Game } from "./game";
import { CAMP_MARKS, drawGround, type Eye, type Mark, SAND_MARKS } from "./ground";
import { foreground, type Box } from "./monitor";

const MAST_RANGE = 46;
const DRONE_RANGE = 60;
const MACHINE_CHARS: Readonly<Record<MachineId, string>> = { mule: "M", scout: "C", drone1: "1", drone2: "2" };
const MACHINE_STYLE = `1;${foreground(159)}`;

export function eyeOf(game: Game): Eye {
  if (game.camera === "mast") {
    const { yaw } = gazeAt(MAST_EYE, mastSweep(game.seconds));
    return { x: MAST_SPOT[0], z: MAST_SPOT[1], heading: yaw, range: MAST_RANGE };
  }
  return { ...game.bearingOf(game.camera), range: DRONE_RANGE };
}

export function marksOf(game: Game): Mark[] {
  const views = canyonViews(game.mission).map(({ x, z, shot }) => ({
    x,
    z,
    char: shot ? "◉" : "◎",
    style: `1;${foreground(shot ? 71 : 215)}`,
  }));
  const machines = (Object.keys(MACHINE_CHARS) as MachineId[])
    .filter((id) => id !== game.camera)
    .map((id) => ({ ...game.bearingOf(id), char: MACHINE_CHARS[id], style: MACHINE_STYLE }));
  return [...SAND_MARKS, ...views, ...CAMP_MARKS, ...machines];
}

export function feedTextOf(game: Game): FeedText {
  const { mission, camera, vision } = game;
  const flying = camera !== "mast" && mission.machines[camera].deployed;
  const survey = surveyDrone(mission);
  const height = survey?.machine === camera ? survey.altitude : 0;
  const readings =
    camera === "mast"
      ? { vision, battery: null, heading: eyeOf(game).heading, speed: 0, height: MAST_EYE[1] }
      : { vision, battery: mission.machines[camera].battery, heading: game.bearingOf(camera).heading, speed: game.speeds[camera], height };
  return {
    title: feedTitle(mission, camera, mastSubject(null), flying),
    status: feedStatus(mission, camera, flying),
    notes: feedNotes(mission, camera),
    keys: feedKeys(camera, vision, canSteer(mission, camera), game.menu),
    readings: telemetry(readings),
    menu: menuLines(game.menu, mission),
  };
}

export function drawDrone(canvas: Canvas, box: Box, game: Game, withText: boolean): void {
  drawGround(canvas, box, eyeOf(game), marksOf(game));
  if (withText) {
    drawFeedText(canvas, box, feedTextOf(game));
  }
}
