import { describe, expect, it } from "vitest";
import { applyCommand, type Command } from "../game/commands";
import { type MissionState, startMission } from "../game/state";
import { ROWS, wrap } from "../mira/conversation";
import { minitelText } from "../mira/reply";
import {
  advance,
  isRunning,
  nudge,
  NUDGE,
  NUDGE_AWAY,
  openingLines,
  pass,
  REPEAT_AWAY,
  type Tutorial,
  TUTORIAL_START,
  type TutorialSignal,
} from "./tutorial";

const DAWN = startMission(2019);
const STANDBY: Command = { type: "standby", device: "droneCharger", standby: true };
/** The camp once the player put the drone charger on standby, as MIRA asked. */
const SAVED = applyCommand(DAWN, STANDBY);

/** One signal that completes each step, in order, with the mission it leaves. */
const WALKTHROUGH: readonly (readonly [TutorialSignal, MissionState])[] = [
  [{ kind: "view", view: "Screen_Minitel" }, DAWN],
  [{ kind: "view", view: "Screen_Aux_2" }, DAWN],
  [{ kind: "order", command: STANDBY }, SAVED],
  [{ kind: "view", view: "Screen_Alerts" }, SAVED],
  [{ kind: "order", command: { type: "steer", thrust: 1, strafe: 0, climb: 0, yaw: 0 } }, SAVED],
  [{ kind: "view", view: "Screen_Map" }, SAVED],
  [{ kind: "message", text: "etat" }, SAVED],
];

/** Every message MIRA says on the way, the opening first. */
function messages(): (readonly string[])[] {
  const said: (readonly string[])[] = [openingLines(DAWN)];
  let state = TUTORIAL_START;
  for (const [signal, mission] of WALKTHROUGH) {
    const progress = advance(state, signal, mission);
    said.push(progress.lines);
    state = progress.tutorial;
  }
  return said;
}

/** The state at the start of the step of a rank. */
function at(step: number): Tutorial {
  let state = TUTORIAL_START;
  for (const [signal, mission] of WALKTHROUGH.slice(0, step)) {
    state = advance(state, signal, mission).tutorial;
  }
  return state;
}

/** Rows a message takes on the tube, after the name of MIRA. */
const rows = (lines: readonly string[]): number =>
  lines.reduce((sum, line) => sum + wrap(`MIRA> ${line}`, 6).length, 0);

describe("advance", () => {
  it("runs from the start, until every step is done on its real signal", () => {
    expect(isRunning(TUTORIAL_START)).toBe(true);
    WALKTHROUGH.forEach(([signal, mission], step) => {
      expect(advance(at(step), signal, mission).tutorial.step).toBe(step + 1);
    });
    expect(isRunning(at(WALKTHROUGH.length))).toBe(false);
  });

  it("ignores what the current step does not ask for, but remembers it", () => {
    const ignored: [number, TutorialSignal][] = [
      [0, { kind: "view", view: null }],
      [0, { kind: "message", text: "ETAT" }],
      [1, { kind: "view", view: "Screen_Checklist" }],
      [1, { kind: "order", command: { type: "generator", on: true } }],
      [2, { kind: "order", command: { type: "standby", device: "lab", standby: false } }],
      [3, { kind: "view", view: "Screen_Drone" }],
      [4, { kind: "order", command: { type: "deploy", machine: "mule", deployed: true } }],
    ];
    for (const [step, signal] of ignored) {
      const progress = advance(at(step), signal, DAWN);
      expect(progress.lines).toEqual([]);
      expect(progress.tutorial.step).toBe(step);
    }
    const state = at(1);
    const seated = advance(state, { kind: "view", view: null }, DAWN).tutorial;
    expect(seated.reached).toEqual(["seat"]);
    expect(advance(seated, { kind: "view", view: null }, DAWN).tutorial).toBe(seated);
  });

  it("skips a step done ahead of the script with one line, but not coming back or typing", () => {
    const ahead = [
      { kind: "view", view: "Screen_Alerts" },
      { kind: "order", command: { type: "autopilot", autopilot: { mode: "map" } } },
      { kind: "view", view: "Screen_Map" },
      { kind: "message", text: "etat" },
    ] as const;
    const state = ahead.reduce((current: Tutorial, signal) => advance(current, signal, SAVED).tutorial, at(2));
    expect(state.step).toBe(2);
    const progress = advance(state, WALKTHROUGH[2][0], SAVED);
    expect(progress.tutorial.step).toBe(6);
    expect(progress.lines).toEqual(expect.arrayContaining(["TU AS DEJA VU L'ECRAN ALERTES.", "TU AS DEJA PILOTE LE DRONE."]));
    expect(progress.lines).toContain("TU AS DEJA VU LA CARTE.");
    expect(progress.lines.at(-1)).toBe("ESSAIE : TAPE ETAT PUIS ENTREE.");
  });

  it("hands over the day at the end, and how to answer the suggestions that follow", () => {
    const { tutorial, lines } = advance(at(6), WALKTHROUGH[6][0], DAWN);
    expect(tutorial).toMatchObject({ skipped: false });
    expect(lines).toEqual([
      "LA VISITE EST FINIE. JOUR 1 : A TOI DE JOUER.",
      "L'OBJECTIF ET SON ETAPE SONT EN HAUT A GAUCHE.",
      "QUAND JE PROPOSE UN ORDRE : O POUR OUI, N POUR NON.",
    ]);
  });

  it("hands over the day on a skip too, and takes no signal once over but the way back to the Minitel", () => {
    const { tutorial, lines } = advance(at(2), { kind: "skip" }, DAWN);
    expect(tutorial).toMatchObject({ skipped: true });
    expect(isRunning(tutorial)).toBe(false);
    expect(lines).toEqual([
      "VISITE PASSEE. JOUR 1 :",
      "OBJECTIF : CARTOGRAPHIER LE CANYON.",
      "L'OBJECTIF ET SON ETAPE SONT EN HAUT A GAUCHE.",
      "QUAND JE PROPOSE UN ORDRE : O POUR OUI, N POUR NON.",
    ]);
    const noObjective = { ...DAWN, objectives: [] };
    expect(advance(at(2), { kind: "skip" }, noObjective).lines).toHaveLength(3);
    expect(advance(tutorial, WALKTHROUGH[2][0], DAWN)).toEqual({ tutorial, lines: [] });
    expect(advance(tutorial, { kind: "skip" }, DAWN)).toEqual({ tutorial, lines: [] });
  });

  it("repeats what to do on the way back to the Minitel after a while away, during the visit only", () => {
    const back: TutorialSignal = { kind: "view", view: "Screen_Minitel" };
    const away = (state: Tutorial, seconds: number) => pass(state, seconds, null);
    const read = (state: Tutorial) => pass(state, 0, "Screen_Minitel");
    expect(advance(away(read(at(1)), REPEAT_AWAY - 1), back, DAWN).lines).toEqual([]);
    const reminded = advance(away(read(at(1)), REPEAT_AWAY), back, DAWN);
    expect(reminded.lines).toEqual(["RAPPEL : OUVRE L'ECRAN ENERGIE."]);
    expect(reminded.tutorial.away).toBe(0);
    const over = advance(at(1), { kind: "skip" }, DAWN).tutorial;
    expect(advance(away(read(over), REPEAT_AWAY), back, DAWN).lines).toEqual([]);
    const reading = read(at(1));
    expect(read(reading)).toBe(reading);
  });

  it("does not repeat an instruction said while the player was away, that he has not read yet", () => {
    const back: TutorialSignal = { kind: "view", view: "Screen_Minitel" };
    const done = advance(at(1), WALKTHROUGH[1][0], DAWN).tutorial;
    expect(done.briefed).toBe(false);
    expect(advance(pass(done, REPEAT_AWAY, null), back, DAWN).lines).toEqual([]);
  });

  it("says each reminder in one row of the tube, past the first step that coming back completes", () => {
    for (let step = 1; step < WALKTHROUGH.length; step += 1) {
      const state = pass(pass(at(step), 0, "Screen_Minitel"), REPEAT_AWAY, null);
      const { lines } = advance(state, { kind: "view", view: "Screen_Minitel" }, DAWN);
      expect(lines, String(step)).toHaveLength(1);
      expect(rows(lines)).toBe(1);
    }
  });
});

describe("what MIRA says", () => {
  it("opens with who she is, the deal, how to skip and the first gesture", () => {
    const opening = openingLines(DAWN).join(" ");
    expect(opening).toContain("JE SUIS MIRA");
    expect(opening).toContain("TON BUT : TENIR 4 JOURS.");
    expect(opening).toContain("CHAQUE JOUR A UN OBJECTIF.");
    expect(opening).toContain("TU DECIDES");
    expect(opening).toContain("PUIS VISE LE MINITEL ET CLIQUE.");
    expect(openingLines(DAWN).at(-1)).toBe("ECHAP PUIS 2 : PASSER LA VISITE.");
  });

  it("tells what changed with the numbers of the mission", () => {
    const said = messages();
    expect(said[2]).toContain("LE CAMP PRODUIT 225 W ET CONSOMME 2600 W.");
    expect(said[2]).toContain("SANS RIEN FAIRE, JE COUPE DES APPAREILS A 17:45.");
    expect(said[2]).toContain("A FAIRE AU PUPITRE : PASSER LE CAMP EN MODE ECONOMIE.");
    expect(said[3][1]).toBe("PLUS DE COUPURE AVANT CE SOIR.");
    expect(said[4]).toContain("1. LE DRONE PREND 3 PHOTOS DU CANYON.");
    expect(said[5]).toContain("LA, TAPE P POUR LA PHOTO : 0 SUR 3.");
  });

  it("warns of a cut still coming, a climate left off, and launches a drone when none flies", () => {
    const lab = applyCommand(DAWN, { type: "standby", device: "lab", standby: true });
    const climate = applyCommand(lab, { type: "standby", device: "climate", standby: true });
    const lines = advance(at(2), { kind: "order", command: STANDBY }, climate).lines;
    expect(lines[0]).toMatch(/^BIEN\. LE CAMP CONSOMME \d+ W\.$/);
    expect(lines).toContain("RALLUME LA CLIM : SANS ELLE, TU CHAUFFES.");
    expect(advance(at(2), { kind: "order", command: STANDBY }, lab).lines[1]).toMatch(/^JE COUPERAI QUAND MEME A /);
    const grounded = { ...SAVED, machines: { ...SAVED.machines, drone1: { ...SAVED.machines.drone1, deployed: false } } };
    expect(advance(at(3), WALKTHROUGH[3][0], grounded).lines).toContain("LANCE UN DRONE AU PUPITRE, A DROITE.");
  });

  it("completes the saving on the generator too, and asks for any standby when no cut is coming", () => {
    expect(advance(at(2), { kind: "order", command: { type: "generator", on: true } }, DAWN).tutorial.step).toBe(3);
    const devices = Object.fromEntries(
      Object.entries(DAWN.devices).map(([id, device]) => [id, { ...device, standby: true }]),
    ) as MissionState["devices"];
    const idle = { ...DAWN, devices };
    const lines = advance(at(1), WALKTHROUGH[1][0], idle).lines;
    expect(lines).toContain("AU PUPITRE, METS UN APPAREIL EN VEILLE.");
    expect(lines.some((line) => line.startsWith("SANS RIEN FAIRE"))).toBe(false);
    const found = { ...SAVED, exploration: { ...SAVED.exploration, found: [{ site: "seep" as const, day: 1, minute: 300 }] } };
    expect(advance(at(5), WALKTHROUGH[5][0], found).lines[0]).toBe("1 SITE(S) CONNU(S) SUR LA CARTE.");
  });

  it("writes each message so that it fits the tube at once, as the Minitel writes it", () => {
    for (const lines of messages()) {
      expect(rows(lines)).toBeLessThanOrEqual(ROWS);
      for (const line of lines) {
        expect(line).toBe(minitelText(line));
      }
    }
  });
});

describe("the nudge", () => {
  const away = (state: Tutorial, seconds: number): Tutorial => pass(state, seconds, "Screen_Aux_2");

  it("shows once the player has been away from the Minitel a while, the step not done", () => {
    const state = at(1);
    expect(nudge(away(state, NUDGE_AWAY - 1))).toBe("");
    const waiting = away(away(state, NUDGE_AWAY - 1), 1);
    expect(nudge(waiting)).toBe(NUDGE);
    expect(NUDGE).toBe("MIRA t'attend au Minitel");
  });

  it("goes away when he looks at the Minitel or does the step, and never shows after the visit", () => {
    const waiting = away(at(1), NUDGE_AWAY);
    expect(nudge(pass(waiting, 1, "Screen_Minitel"))).toBe("");
    expect(nudge(advance(waiting, WALKTHROUGH[1][0], DAWN).tutorial)).toBe("");
    expect(nudge(away(advance(waiting, { kind: "skip" }, DAWN).tutorial, NUDGE_AWAY))).toBe("");
  });
});
