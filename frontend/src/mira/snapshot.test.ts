import { describe, expect, it } from "vitest";
import { type MissionState, startMission } from "../game/state";
import { missionSnapshot } from "./snapshot";

const DAWN = startMission(2019);

describe("missionSnapshot", () => {
  it("sums the mission up in the shape of the gateway", () => {
    expect(missionSnapshot(DAWN)).toEqual({
      day: 1,
      minute: 300,
      outcome: "running",
      resources: { energy: 8, water: 12, fuel: 10, parts: 3 },
      explorer: { hydration: 100, temperature: 37 },
      vigilance: { score: 100, level: "alert" },
      camp: DAWN.camp,
      standby: [],
      machines: [
        { id: "mule", battery: 100, status: "ok", deployed: false },
        { id: "scout", battery: 100, status: "ok", deployed: true },
        { id: "drone1", battery: 100, status: "ok", deployed: true },
        { id: "drone2", battery: 100, status: "ok", deployed: false },
      ],
      crises: [],
      objective: "Cartographier la dune 7 au drone",
    });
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
    expect(JSON.stringify({ question: "x".repeat(120), snapshot }).length).toBeLessThan(8192);
  });
});
