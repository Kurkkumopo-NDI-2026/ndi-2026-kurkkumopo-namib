import { describe, expect, it } from "vitest";
import { openCrisis } from "../game/decisions";
import { type MissionState, startMission } from "../game/state";
import { isWhatIf, projectionLines, whatIfCommand, whatIfLines } from "./whatIf";

const STATE: MissionState = { ...startMission(2019), minute: 10 * 60, plannedDay: 1 };

function withCamp(camp: Partial<MissionState["camp"]>): MissionState {
  return { ...STATE, camp: { ...STATE.camp, ...camp } };
}

describe("isWhatIf", () => {
  it("is true for SI followed by something MIRA can order", () => {
    expect(isWhatIf("si labo veille")).toBe(true);
    expect(isWhatIf("Et si je démarre le groupe ?")).toBe(true);
    expect(isWhatIf("SI RAPPEL DRONE")).toBe(true);
    expect(isWhatIf("si 2")).toBe(true);
    expect(isWhatIf("si la mule sort")).toBe(true);
  });

  it("is false without SI or without a target", () => {
    expect(isWhatIf("labo veille")).toBe(false);
    expect(isWhatIf("si tu veux")).toBe(false);
    expect(isWhatIf("sinon le groupe")).toBe(false);
  });
});

describe("whatIfCommand", () => {
  it("switches a device either way, or the other way from now", () => {
    expect(whatIfCommand("si labo veille", STATE)).toEqual({ type: "standby", device: "lab", standby: true });
    expect(whatIfCommand("si j'allume la clim", STATE)).toEqual({ type: "standby", device: "climate", standby: false });
    expect(whatIfCommand("si antenne", STATE)).toEqual({ type: "standby", device: "antenna", standby: true });
    expect(whatIfCommand("si ecrans", STATE)).toEqual({ type: "standby", device: "monitors", standby: true });
  });

  it("tells the two chargers apart", () => {
    expect(whatIfCommand("si recharge drones veille", STATE)).toEqual({
      type: "standby",
      device: "droneCharger",
      standby: true,
    });
    expect(whatIfCommand("si je coupe le chargeur des robots", STATE)).toEqual({
      type: "standby",
      device: "robotCharger",
      standby: true,
    });
  });

  it("moves the panels, the turbines and the generator", () => {
    expect(whatIfCommand("si repli panneaux", STATE)).toEqual({ type: "foldPanels", folded: true });
    expect(whatIfCommand("si panneaux", withCamp({ panelsFolded: true }))).toEqual({ type: "foldPanels", folded: false });
    expect(whatIfCommand("si je deplie les panneaux", STATE)).toEqual({ type: "foldPanels", folded: false });
    expect(whatIfCommand("si freine eoliennes", STATE)).toEqual({ type: "brakeTurbines", braked: true });
    expect(whatIfCommand("si libere eoliennes", STATE)).toEqual({ type: "brakeTurbines", braked: false });
    expect(whatIfCommand("si groupe", STATE)).toEqual({ type: "generator", on: true });
    expect(whatIfCommand("si groupe", withCamp({ generatorOn: true }))).toEqual({ type: "generator", on: false });
    expect(whatIfCommand("si arrete le generateur", STATE)).toEqual({ type: "generator", on: false });
  });

  it("sends, recalls and repairs the machines", () => {
    expect(whatIfCommand("si rappel eclaireur", STATE)).toEqual({ type: "deploy", machine: "scout", deployed: false });
    expect(whatIfCommand("si mule", STATE)).toEqual({ type: "deploy", machine: "mule", deployed: true });
    expect(whatIfCommand("si je lance la mule", STATE)).toEqual({ type: "deploy", machine: "mule", deployed: true });
    expect(whatIfCommand("si repare la mule", STATE)).toEqual({ type: "repair", machine: "mule" });
  });

  it("picks the drone the order can move, unless its number is given", () => {
    expect(whatIfCommand("si rappel drone", STATE)).toEqual({ type: "deploy", machine: "drone1", deployed: false });
    expect(whatIfCommand("si sors drone", STATE)).toEqual({ type: "deploy", machine: "drone2", deployed: true });
    expect(whatIfCommand("si drone 2", STATE)).toEqual({ type: "deploy", machine: "drone2", deployed: true });
    expect(whatIfCommand("si rappel drone 2", STATE)).toEqual({ type: "deploy", machine: "drone2", deployed: false });
    expect(whatIfCommand("si drone1", STATE)).toEqual({ type: "deploy", machine: "drone1", deployed: false });
    expect(whatIfCommand("si drone", STATE)).toEqual({ type: "deploy", machine: "drone1", deployed: false });
    const docked = { ...STATE.machines, drone1: { ...STATE.machines.drone1, deployed: false } };
    expect(whatIfCommand("si rappel drone", { ...STATE, machines: docked })).toEqual({
      type: "deploy",
      machine: "drone1",
      deployed: false,
    });
  });

  it("takes an option of the open crisis by its number", () => {
    const storm = openCrisis(STATE, "sandstorm");
    expect(whatIfCommand("si 3", storm)).toEqual({ type: "choose", crisis: 1, option: 2 });
    expect(whatIfCommand("si 3", STATE)).toBeNull();
    expect(whatIfCommand("si on attend", STATE)).toBeNull();
  });
});

describe("whatIfLines", () => {
  it("compares the order with the day as it goes", () => {
    const lines = whatIfLines("si labo veille", STATE)!;
    expect(lines[0]).toBe("Mettre le labo en veille :");
    expect(lines[1]).toMatch(/^ENERGIE CE SOIR \d+\.\d KWH AU LIEU DE \d+\.\d\.$/);
  });

  it("says why an order cannot be given, or that no crisis is open", () => {
    expect(whatIfLines("si repare la mule", STATE)).toEqual(["La mule n'a rien à réparer."]);
    expect(whatIfLines("si 2", STATE)).toEqual(["AUCUNE CRISE OUVERTE A CHOISIR."]);
  });

  it("leaves other questions alone", () => {
    expect(whatIfLines("meteo", STATE)).toBeNull();
  });
});

describe("projectionLines", () => {
  it("tells where the day is heading", () => {
    expect(projectionLines(STATE)[0]).toMatch(/^ENERGIE CE SOIR \d+\.\d KWH/);
  });
});
