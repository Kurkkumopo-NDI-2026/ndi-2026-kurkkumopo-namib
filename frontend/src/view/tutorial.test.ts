import { describe, expect, it } from "vitest";
import { applyCommand, type Command } from "../game/commands";
import { type MissionState, startMission } from "../game/state";
import { ROWS, wrap } from "../mira/conversation";
import { minitelText } from "../mira/reply";
import {
  advance,
  allows,
  HELD_BACK,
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
  VISIT_MINUTES_PER_SECOND,
} from "./tutorial";

const DAWN = startMission(2019);
const ECONOMY: Command = { type: "economy", on: true };
/** The camp once the player pulled the economy lever, as MIRA asked. */
const SAVED = applyCommand(DAWN, ECONOMY);

/** One signal that completes each step, in order, with the mission it leaves. */
const WALKTHROUGH: readonly (readonly [TutorialSignal, MissionState])[] = [
  [{ kind: "view", view: "Screen_Minitel" }, DAWN],
  [{ kind: "view", view: "Screen_Aux_2" }, DAWN],
  [{ kind: "order", command: ECONOMY }, SAVED],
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
      [2, { kind: "order", command: { type: "standby", device: "droneCharger", standby: true } }],
      [2, { kind: "order", command: { type: "generator", on: true } }],
      [2, { kind: "order", command: { type: "economy", on: false } }],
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

  it("skips a screen seen ahead of the script with one line, but not an order, coming back or typing", () => {
    const ahead = [
      { kind: "view", view: "Screen_Alerts" },
      { kind: "order", command: { type: "autopilot", autopilot: { mode: "map" } } },
      { kind: "view", view: "Screen_Map" },
      { kind: "message", text: "etat" },
    ] as const;
    const state = ahead.reduce((current: Tutorial, signal) => advance(current, signal, SAVED).tutorial, at(2));
    expect(state.step).toBe(2);
    const saved = advance(state, WALKTHROUGH[2][0], SAVED);
    expect(saved.tutorial.step).toBe(4);
    expect(saved.lines).toContain("TU AS DEJA VU L'ECRAN ALERTES.");
    expect(saved.lines).toContain("OUVRE L'ECRAN DRONE, EN BAS AU MILIEU.");
    const flown = advance(saved.tutorial, WALKTHROUGH[4][0], SAVED);
    expect(flown.tutorial.step).toBe(6);
    expect(flown.lines).toContain("TU AS DEJA VU LA CARTE.");
    expect(flown.lines.at(-1)).toBe("ESSAIE : TAPE ETAT PUIS ENTREE.");
  });

  it("skips the energy screen seen ahead, but not the economy lever pulled before its step", () => {
    const seen = advance(at(0), { kind: "view", view: "Screen_Aux_2" }, DAWN).tutorial;
    const ahead = advance(seen, WALKTHROUGH[0][0], DAWN);
    expect(ahead.tutorial.step).toBe(2);
    expect(ahead.lines).toContain("TU AS DEJA VU L'ECRAN ENERGIE.");
    expect(ahead.lines.at(-1)).toBe("CLIQUE SON LEVIER ECO.");
    const early = advance(at(1), { kind: "order", command: ECONOMY }, SAVED).tutorial;
    expect(early.reached).toContain("save");
    const energy = advance(early, WALKTHROUGH[1][0], SAVED);
    expect(energy.tutorial.step).toBe(2);
    expect(energy.lines.at(-1)).toBe("CLIQUE SON LEVIER ECO.");
  });

  it("hands over the day at the end, and how to answer the suggestions that follow", () => {
    const { tutorial, lines } = advance(at(6), WALKTHROUGH[6][0], DAWN);
    expect(tutorial).toMatchObject({ skipped: false });
    expect(lines).toEqual([
      "LA VISITE EST FINIE. JOUR 1 : A TOI DE JOUER.",
      "OBJECTIF ET ETAPES : ECRAN CHECK-LIST.",
      "QUAND JE PROPOSE UN ORDRE : O POUR OUI, N POUR NON.",
      "TAPE CODE : RELIER UNE IA DU QG AU CAMP.",
    ]);
  });

  it("hands over the day on a skip too, and takes no signal once over but the way back to the Minitel", () => {
    const { tutorial, lines } = advance(at(2), { kind: "skip" }, DAWN);
    expect(tutorial).toMatchObject({ skipped: true });
    expect(isRunning(tutorial)).toBe(false);
    expect(lines).toEqual([
      "VISITE PASSEE. JOUR 1 :",
      "OBJECTIF : CARTOGRAPHIER LE CANYON.",
      "OBJECTIF ET ETAPES : ECRAN CHECK-LIST.",
      "QUAND JE PROPOSE UN ORDRE : O POUR OUI, N POUR NON.",
      "TAPE CODE : RELIER UNE IA DU QG AU CAMP.",
    ]);
    const noObjective = { ...DAWN, objectives: [] };
    expect(advance(at(2), { kind: "skip" }, noObjective).lines).toHaveLength(4);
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
    expect(said[2].slice(-3)).toEqual([
      "LE MODE ECONOMIE MET EN VEILLE CE QUI NE SERT PAS.",
      "LE PUPITRE EST A GAUCHE DU MINITEL.",
      "CLIQUE SON LEVIER ECO.",
    ]);
    expect(said[2].join(" ")).not.toContain("A FAIRE AU PUPITRE");
    expect(said[3][1]).toBe("PLUS DE COUPURE AVANT CE SOIR.");
    expect(said[4]).toContain("1. LE DRONE PREND 3 PHOTOS DU CANYON.");
    expect(said[5]).toContain("LA, TAPE P POUR LA PHOTO : 0 SUR 3.");
  });

  it("warns of a cut still coming, a climate left off, and launches a drone when none flies", () => {
    const lab = applyCommand(DAWN, { type: "standby", device: "lab", standby: true });
    const climate = applyCommand(lab, { type: "standby", device: "climate", standby: true });
    const lines = advance(at(2), { kind: "order", command: ECONOMY }, climate).lines;
    expect(lines[0]).toMatch(/^BIEN\. LE CAMP CONSOMME \d+ W\.$/);
    expect(lines).toContain("RALLUME LA CLIM : SANS ELLE, TU CHAUFFES.");
    expect(advance(at(2), { kind: "order", command: ECONOMY }, lab).lines[1]).toMatch(/^JE COUPERAI QUAND MEME A /);
    const grounded = { ...SAVED, machines: { ...SAVED.machines, drone1: { ...SAVED.machines.drone1, deployed: false } } };
    expect(advance(at(3), WALKTHROUGH[3][0], grounded).lines).toContain("LANCE UN DRONE AU PUPITRE, A DROITE.");
  });

  it("completes the saving on the economy lever only, and tells no cut when none is coming", () => {
    expect(advance(at(2), { kind: "order", command: { type: "generator", on: true } }, DAWN).tutorial.step).toBe(2);
    expect(advance(at(2), { kind: "order", command: ECONOMY }, DAWN).tutorial.step).toBe(3);
    const devices = Object.fromEntries(
      Object.entries(DAWN.devices).map(([id, device]) => [id, { ...device, standby: true }]),
    ) as MissionState["devices"];
    const idle = { ...DAWN, devices };
    const lines = advance(at(1), WALKTHROUGH[1][0], idle).lines;
    expect(lines.slice(1)).toEqual([
      "LE MODE ECONOMIE MET EN VEILLE CE QUI NE SERT PAS.",
      "LE PUPITRE EST A GAUCHE DU MINITEL.",
      "CLIQUE SON LEVIER ECO.",
    ]);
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

describe("the orders during the visit", () => {
  const STEER: Command = { type: "steer", thrust: 1, strafe: 0, climb: 0, yaw: 0 };
  const FLYING: readonly Command[] = [
    STEER,
    { type: "autopilot", autopilot: { mode: "map" } },
    { type: "autopilot", autopilot: null },
    { type: "photo" },
    { type: "deploy", machine: "drone1", deployed: true },
  ];
  const OTHERS: readonly Command[] = [
    { type: "standby", device: "lab", standby: true },
    { type: "economy", on: false },
    { type: "generator", on: true },
    { type: "deploy", machine: "drone1", deployed: false },
    { type: "deploy", machine: "mule", deployed: true },
    { type: "repair", machine: "drone1" },
    { type: "expedition", site: "seep" },
  ];
  const CHOOSE: Command = { type: "choose", crisis: 1, option: 0 };

  it("holds back every order but the answer to a crisis on the steps that only show a screen or ask to type", () => {
    for (const step of [0, 1, 3, 5, 6]) {
      for (const command of [ECONOMY, ...FLYING, ...OTHERS]) {
        expect(allows(at(step), command), `${step} ${command.type}`).toBe(false);
      }
      expect(allows(at(step), CHOOSE)).toBe(true);
    }
  });

  it("lets through on the saving step only the economy lever pulled, and the answer to a crisis", () => {
    expect(allows(at(2), ECONOMY)).toBe(true);
    expect(allows(at(2), CHOOSE)).toBe(true);
    for (const command of [...FLYING, ...OTHERS]) {
      expect(allows(at(2), command), command.type).toBe(false);
    }
  });

  it("lets through on the flying step the stick, the autopilot, a photo and a launch, and the answer to a crisis", () => {
    for (const command of [...FLYING, CHOOSE]) {
      expect(allows(at(4), command), command.type).toBe(true);
    }
    for (const command of [ECONOMY, ...OTHERS]) {
      expect(allows(at(4), command), command.type).toBe(false);
    }
  });

  it("lets everything through once the visit is done or skipped", () => {
    const skipped = advance(at(1), { kind: "skip" }, DAWN).tutorial;
    for (const state of [at(WALKTHROUGH.length), skipped]) {
      expect(isRunning(state)).toBe(false);
      for (const command of [ECONOMY, ...FLYING, ...OTHERS, CHOOSE]) {
        expect(allows(state, command), command.type).toBe(true);
      }
    }
  });

  it("says so on the visor, and runs the clock a mission minute per real minute", () => {
    expect(HELD_BACK).toBe("Pas maintenant : suis la visite de MIRA");
    expect(60 * VISIT_MINUTES_PER_SECOND).toBe(1);
  });
});
