import { describe, expect, it } from "vitest";
import { launchExpedition } from "../game/expedition";
import { type MachineId, type MissionState, startMission } from "../game/state";
import { CANYON_VIEWS } from "../game/survey";
import { currentStep, type Guide, guideLines, objectiveGuide } from "./guide";

/** The first morning: drone 1 out for the photos of the canyon. */
const dawn = startMission(1);
const ALL_SHOTS = CANYON_VIEWS.map((_, index) => index);

function withMachine(state: MissionState, id: MachineId, deployed: boolean): MissionState {
  return { ...state, machines: { ...state.machines, [id]: { ...state.machines[id], deployed } } };
}

function withAntenna(state: MissionState, standby: boolean): MissionState {
  return { ...state, devices: { ...state.devices, antenna: { ...state.devices.antenna, standby } } };
}

function withSurvey(state: MissionState, shots: readonly number[], analysis: number): MissionState {
  return { ...state, survey: { ...state.survey, shots, analysis } };
}

/** The states of the steps of a guide, in order. */
const states = (guide: Guide) => guide.steps.map(({ state }) => state);

describe("objectiveGuide", () => {
  it("cuts the map of the canyon in four steps, and asks to launch a drone when none flies", () => {
    const grounded = withMachine(dawn, "drone1", false);
    const guide = objectiveGuide(grounded);
    expect(guide.title).toBe("Jour 1 · Cartographier le canyon");
    expect(guide.steps.map(({ label }) => label)).toEqual([
      "Lancer un drone",
      "Photographier le canyon 0 / 3",
      "Le QG analyse les photos 0 %",
      "Envoyer la mule explorer le canyon",
    ]);
    expect(states(guide)).toEqual(["now", "todo", "todo", "todo"]);
    expect(currentStep(guide)?.how).toBe("Au pupitre : clique le levier d'un drone");
  });

  it("asks for the photos while a drone flies, and counts them", () => {
    const guide = objectiveGuide(withSurvey(dawn, [0], 0));
    expect(states(guide)).toEqual(["done", "now", "todo", "todo"]);
    expect(currentStep(guide)).toMatchObject({
      label: "Photographier le canyon 1 / 3",
      how: "Écran drone : suis le repère PHOTO, touche P",
    });
  });

  it("lets the QG read the photos while the antenna runs, and asks to switch it back on otherwise", () => {
    const reading = withSurvey(withMachine(dawn, "drone1", false), ALL_SHOTS, 0.456);
    const guide = objectiveGuide(reading);
    expect(states(guide)).toEqual(["done", "done", "now", "todo"]);
    expect(currentStep(guide)).toMatchObject({
      label: "Le QG analyse les photos 45 %",
      how: "Rien à faire : garde l'antenne allumée",
    });
    expect(currentStep(objectiveGuide(withAntenna(reading, true)))?.how).toBe("Au pupitre : rallume l'antenne");
  });

  it("sends the mule into the canyon once the map is in, and says when it is on its way", () => {
    const charted = withSurvey(dawn, ALL_SHOTS, 1);
    const guide = objectiveGuide(charted);
    expect(states(guide)).toEqual(["done", "done", "done", "now"]);
    expect(currentStep(guide)?.how).toBe("Carte à gauche : T, chiffre du site, Entrée");
    const found = { ...charted, exploration: { ...charted.exploration, found: [{ site: "seep" as const, day: 1, minute: 300 }] } };
    const sent = launchExpedition(found, "seep");
    expect(currentStep(objectiveGuide(sent))?.how).toBe("La mule est en route : rien à faire");
  });

  it("marks every step done once the objective is", () => {
    const objectives = dawn.objectives.map((objective) => ({ ...objective, done: objective.id === "survey" }));
    const guide = objectiveGuide({ ...dawn, objectives });
    expect(states(guide)).toEqual(["done", "done", "done", "done"]);
    expect(currentStep(guide)).toBeNull();
  });

  it("asks to get the worker of the day out, then to let the work go on", () => {
    const panels = { ...dawn, day: 2 };
    const docked = objectiveGuide(panels);
    expect(docked.title).toBe("Jour 2 · Nettoyer les panneaux solaires");
    expect(docked.steps).toEqual([
      { label: "Sortir la mule", how: "Au pupitre : clique le levier de la mule", state: "now" },
      { label: "Laisser le travail avancer 0 %", how: "Rien à faire : surveille les alertes", state: "todo" },
    ]);
    expect(states(objectiveGuide(withMachine(panels, "mule", true)))).toEqual(["done", "now"]);
    const report = { ...dawn, day: 4 };
    expect(currentStep(objectiveGuide(report))?.label).toBe("Laisser le travail avancer 0 %");
    expect(currentStep(objectiveGuide(withAntenna(report, true)))).toMatchObject({
      label: "Allumer l'antenne",
      how: "Au pupitre : rallume l'antenne",
    });
  });

  it("has no step on a day without an objective, or for an objective it has no rule for", () => {
    expect(objectiveGuide({ ...dawn, objectives: [] })).toEqual({ title: "Jour 1 · Tiens jusqu'au soir", steps: [] });
    const unknown = { id: "fogNets", label: "Filets à brouillard", day: 1, done: false, progress: 0 };
    expect(objectiveGuide({ ...dawn, objectives: [unknown] })).toEqual({ title: "Jour 1 · Filets à brouillard", steps: [] });
  });
});

describe("guideLines", () => {
  it("numbers the steps with their marks, and the gesture under the one to do now", () => {
    expect(guideLines(objectiveGuide(withSurvey(dawn, [0, 2], 0)))).toEqual([
      "Jour 1 · Cartographier le canyon",
      "[X] 1. Lancer un drone",
      " >  2. Photographier le canyon 2 / 3",
      "       Écran drone : suis le repère PHOTO, touche P",
      "[ ] 3. Le QG analyse les photos 0 %",
      "[ ] 4. Envoyer la mule explorer le canyon",
    ]);
  });

  it("says the objective is reached once every step is done, and nothing more on a day without one", () => {
    const objectives = dawn.objectives.map((objective) => ({ ...objective, done: true }));
    expect(guideLines(objectiveGuide({ ...dawn, objectives })).at(-1)).toBe("Objectif atteint : tiens jusqu'au soir");
    expect(guideLines(objectiveGuide({ ...dawn, objectives: [] }))).toEqual(["Jour 1 · Tiens jusqu'au soir"]);
  });
});
