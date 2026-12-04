import { describe, expect, it } from "vitest";
import { type MissionState, startMission } from "../game/state";
import { project } from "../game/projection";
import { missionSnapshot, projectionSummary } from "./snapshot";

const DAWN = startMission(2019);

describe("missionSnapshot", () => {
  it("sums the mission up in the shape of the gateway", () => {
    expect(missionSnapshot(DAWN)).toEqual({
      day: 1,
      minute: 300,
      time: "05:00",
      outcome: "running",
      resources: { energy: 8, water: 12, fuel: 10, parts: 3 },
      explorer: { hydration: 100, temperature: 37 },
      vigilance: { score: 100, level: "alert" },
      weather: { air: 21, ground: 22, wind: 9, sunlight: 0 },
      forecasts: [],
      camp: DAWN.camp,
      power: { solar: 0, wind: 225, generator: 0, consumption: 2600, net: -2375, capacity: 12, shed: [] },
      standby: [],
      machines: [
        { id: "mule", battery: 100, status: "ok", deployed: false },
        { id: "scout", battery: 100, status: "ok", deployed: true },
        { id: "drone1", battery: 100, status: "ok", deployed: true },
        { id: "drone2", battery: 100, status: "ok", deployed: false },
      ],
      droneReturnBattery: 20,
      crises: [],
      objective: "Cartographier la dune 7 au drone",
      projection: projectionSummary(project(DAWN)),
    });
  });

  it("sums a projection up in plain numbers, with the announced event if it comes", () => {
    const storm = { kind: "sandstorm" as const, day: 1, minute: 15 * 60, probability: 0.7 };
    const morning: MissionState = { ...DAWN, minute: 10 * 60, plannedDay: 1, forecasts: [storm] };
    const summary = projectionSummary(project(morning));
    expect(summary).toMatchObject({
      time: "19:59",
      objective: 0,
      forecast: { kind: "sandstorm", time: "15:00", probability: 0.7, risk: { machines: [], panels: true } },
    });
    expect(summary.low.time).toMatch(/^\d\d:\d\d$/);
    expect(missionSnapshot(morning).forecasts).toEqual([{ kind: "sandstorm", time: "15:00", probability: 0.7 }]);
    const shed = projectionSummary(project({ ...morning, resources: { ...morning.resources, energy: 0.2 } }));
    expect(shed.shedding?.devices[0]).toBe("lab");
    expect(projectionSummary(project({ ...morning, objectives: [] })).objective).toBeNull();
  });

  it("keeps every value within the bounds the backend checks", () => {
    const long = "x".repeat(100);
    const crisis = (id: number) => ({
      id,
      kind: "kit" as const,
      title: long,
      options: [1, 2, 3, 4].map(() => ({ label: long, cost: "" })),
      secondsLeft: 700.2,
    });
    const wild: MissionState = {
      ...DAWN,
      day: 12,
      minute: 1500.7,
      resources: { energy: -0.04, water: 1200, fuel: 3.26, parts: 2.5 },
      explorer: { hydration: 120, temperature: 50 },
      devices: { ...DAWN.devices, lab: { ...DAWN.devices.lab, standby: true } },
      machines: { ...DAWN.machines, mule: { ...DAWN.machines.mule, battery: 140.4 } },
      crises: [crisis(1), crisis(2), crisis(3)],
    };
    const snapshot = missionSnapshot(wild);
    expect(snapshot).toMatchObject({
      day: 10,
      minute: 1440,
      resources: { energy: 0, water: 1000, fuel: 3.3, parts: 2 },
      explorer: { hydration: 100, temperature: 45 },
      standby: ["lab"],
      objective: null,
    });
    expect(snapshot.machines[0].battery).toBe(100);
    expect(snapshot.crises).toHaveLength(2);
    expect(snapshot.crises[0]).toEqual({ id: 1, title: "x".repeat(80), options: Array(3).fill("x".repeat(80)), secondsLeft: 600 });
    const history = Array(3).fill({ question: "é".repeat(120), answer: "é".repeat(280) });
    const worst = JSON.stringify({ question: "é".repeat(120), snapshot, history, projection: "é".repeat(600) });
    expect(new TextEncoder().encode(worst).length).toBeLessThan(8192);
  });
});
