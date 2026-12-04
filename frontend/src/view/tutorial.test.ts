import { describe, expect, it } from "vitest";
import { COLUMNS } from "../mira/conversation";
import { minitelText } from "../mira/reply";
import {
  advance,
  isRunning,
  miraLines,
  SKIP_HINT,
  type Tutorial,
  TUTORIAL_START,
  type TutorialSignal,
  tutorialPanel,
} from "./tutorial";

/** One signal that completes each step, in order. */
const WALKTHROUGH: readonly TutorialSignal[] = [
  { kind: "view", view: null },
  { kind: "view", view: "Screen_Checklist" },
  { kind: "view", view: null },
  { kind: "order", command: { type: "standby", device: "lab", standby: true } },
  { kind: "order", command: { type: "deploy", machine: "mule", deployed: true } },
  { kind: "order", command: { type: "steer", thrust: 1, strafe: 0, climb: 0, yaw: 0 } },
  { kind: "view", view: "Screen_Alerts" },
  { kind: "message", text: "etat" },
  { kind: "message", text: "Pourquoi ?" },
];

function walk(signals: readonly TutorialSignal[], from = TUTORIAL_START): Tutorial {
  return signals.reduce((state, signal) => advance(state, signal), from);
}

/** The state at the start of the step of a rank. */
const at = (step: number): Tutorial => walk(WALKTHROUGH.slice(0, step));

describe("advance", () => {
  it("runs from the start, until every step is done", () => {
    expect(isRunning(TUTORIAL_START)).toBe(true);
    WALKTHROUGH.forEach((signal, step) => {
      expect(advance(at(step), signal)).toEqual({ step: step + 1, skipped: false });
    });
    expect(isRunning(at(WALKTHROUGH.length))).toBe(false);
  });

  it("takes the economy lever for the step that saves energy", () => {
    const state = at(3);
    expect(advance(state, { kind: "order", command: { type: "economy", on: true } })).not.toBe(state);
  });

  it("ignores what the current step does not ask for", () => {
    const ignored: [number, TutorialSignal][] = [
      [0, { kind: "view", view: "Screen_Minitel" }],
      [0, { kind: "message", text: "ETAT" }],
      [1, { kind: "view", view: "Screen_Minitel" }],
      [1, { kind: "view", view: null }],
      [3, { kind: "order", command: { type: "standby", device: "lab", standby: false } }],
      [3, { kind: "order", command: { type: "economy", on: false } }],
      [3, { kind: "order", command: { type: "generator", on: true } }],
      [4, { kind: "view", view: "Screen_Checklist" }],
      [5, { kind: "order", command: { type: "deploy", machine: "mule", deployed: true } }],
      [5, { kind: "view", view: "Screen_Drone" }],
      [6, { kind: "view", view: "Screen_Metrics" }],
      [7, { kind: "order", command: { type: "generator", on: true } }],
      [8, { kind: "message", text: "ETAT" }],
    ];
    for (const [step, signal] of ignored) {
      const state = at(step);
      expect(advance(state, signal)).toBe(state);
    }
  });

  it("stops at once on a skip, and takes no signal once over", () => {
    const skipped = advance(at(2), { kind: "skip" });
    expect(skipped).toEqual({ step: 2, skipped: true });
    expect(isRunning(skipped)).toBe(false);
    expect(advance(skipped, WALKTHROUGH[2])).toBe(skipped);
    const done = at(WALKTHROUGH.length);
    expect(advance(done, { kind: "skip" })).toBe(done);
  });

  it("keeps the same state when nothing changed", () => {
    const state = at(1);
    expect(advance(state, { kind: "view", view: null })).toBe(state);
  });
});

describe("miraLines", () => {
  it("opens with who MIRA is, where Stéphane is, and how to leave the console", () => {
    const opening = miraLines(TUTORIAL_START).join(" ");
    expect(opening).toContain("JE SUIS MIRA");
    expect(opening).toContain("NAMIB");
    expect(opening).toContain("4 JOURS");
    expect(opening).toContain("TAB OU CLIC");
    expect(opening).toContain("SI TU NE SAIS PLUS QUOI FAIRE, REVIENS ICI");
    expect(opening).toContain("ECHAP PUIS 2 POUR PASSER LA VISITE.");
  });

  it("starts the raid at the end, or on a skip, and reminds that the console is there in doubt", () => {
    const finished = miraLines(at(WALKTHROUGH.length)).join(" ");
    expect(finished).toContain("LE RAID COMMENCE");
    expect(finished).toContain("EN CAS DE DOUTE, REVIENS ME VOIR.");
    expect(miraLines(advance(TUTORIAL_START, { kind: "skip" }))).toEqual([
      "VISITE PASSEE. LE RAID COMMENCE.",
      "EN CAS DE DOUTE, REVIENS ME VOIR.",
      "JE CONSEILLE. O : OUI. N : NON.",
    ]);
  });

  it("writes lines that fit the tube after the name of MIRA, as the Minitel writes them", () => {
    for (let step = 0; step <= WALKTHROUGH.length; step += 1) {
      for (const line of miraLines(at(step))) {
        expect(line).toBe(minitelText(line));
        expect(`MIRA> ${line}`.length).toBeLessThanOrEqual(COLUMNS);
      }
    }
  });
});

describe("tutorialPanel", () => {
  it("ticks the done steps, highlights the current one, and says what to do", () => {
    const panel = tutorialPanel(at(3));
    expect(panel.shown).toBe(true);
    expect(panel.steps.map((step) => step.status)).toEqual([
      "done",
      "done",
      "done",
      "current",
      "todo",
      "todo",
      "todo",
      "todo",
      "todo",
    ]);
    expect(panel.steps[3].label).toBe("Mettre en veille");
    expect(panel.heading).toBe("Étape 4 / 9 · Mettre en veille");
    expect(panel.action).toContain("ÉCO");
  });

  it("starts on leaving the Minitel", () => {
    expect(tutorialPanel(TUTORIAL_START)).toMatchObject({
      heading: "Étape 1 / 9 · Quitter le Minitel",
      action: "Tab ou clic : retour au poste",
    });
  });

  it("goes away once the tutorial is over", () => {
    expect(tutorialPanel(advance(at(4), { kind: "skip" }))).toMatchObject({ shown: false, heading: "", action: "" });
    expect(tutorialPanel(at(WALKTHROUGH.length)).steps.every((step) => step.status === "done")).toBe(true);
  });

  it("tells how to skip from the pause menu", () => {
    expect(SKIP_HINT).toBe("Échap puis 2 : passer la visite");
  });
});
