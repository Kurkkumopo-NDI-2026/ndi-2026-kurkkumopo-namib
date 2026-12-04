import { describe, expect, it } from "vitest";
import { applyCommand } from "../game/commands";
import { type Crisis, type MissionState, startMission } from "../game/state";
import {
  ALARM_EVERY,
  alarmPace,
  cues,
  FAST_TICK_FROM,
  HURRIED_ALARM_EVERY,
  isRefused,
  keyCue,
  type Moment,
  orderCue,
  REMINDER_EVERY,
  TICK_FROM,
} from "./cues";

const MORNING = startMission(2019);
const QUIET = { typed: 0, draft: 0, busy: false, waiting: false, checking: false };

function moment(change: Partial<Moment> = {}): Moment {
  const quiet = { mission: MORNING, focused: null, paused: false, proposal: false, minitel: QUIET, ordered: false };
  return { ...quiet, alert: null, evening: "day", recapTyped: 0, ...change };
}

function crisis(id: number, kind: Crisis["kind"], secondsLeft = 30): Crisis {
  return { id, kind, title: "", options: [], secondsLeft };
}

function withMission(change: Partial<MissionState>): Moment {
  return moment({ mission: { ...MORNING, ...change } });
}

function machine(id: keyof MissionState["machines"], change: Partial<MissionState["machines"]["mule"]>): Moment {
  return withMission({ machines: { ...MORNING.machines, [id]: { ...MORNING.machines[id], ...change } } });
}

describe("cues of the page", () => {
  it("raises nothing while nothing changes", () => {
    expect(cues(moment(), moment())).toEqual([]);
  });

  it("hushes on pause and comes back on resume", () => {
    expect(cues(moment(), moment({ paused: true }))).toEqual(["pause"]);
    expect(cues(moment({ paused: true }), moment())).toEqual(["resume"]);
  });

  it("thumps a screen open and closed", () => {
    expect(cues(moment(), moment({ focused: "Screen_Alerts" }))).toEqual(["screenOpen"]);
    expect(cues(moment({ focused: "Screen_Alerts" }), moment())).toEqual(["screenClose"]);
  });

  it("clicks as MIRA types, chirps as she starts, warbles while she waits, and checks presence", () => {
    expect(cues(moment(), moment({ minitel: { ...QUIET, typed: 3, busy: true } }))).toEqual(["miraKey", "modem"]);
    expect(
      cues(moment({ minitel: { ...QUIET, busy: true } }), moment({ minitel: { ...QUIET, busy: true, typed: 1 } })),
    ).toEqual(["miraKey"]);
    expect(cues(moment(), moment({ minitel: { ...QUIET, waiting: true } }))).toEqual(["thinking"]);
    expect(cues(moment(), moment({ minitel: { ...QUIET, checking: true } }))).toEqual(["presence"]);
  });

  it("notices a proposal, then hears it accepted when an order went through, refused otherwise", () => {
    expect(cues(moment(), moment({ proposal: true }))).toEqual(["proposal"]);
    expect(cues(moment({ proposal: true }), moment({ ordered: true }))).toEqual(["accept"]);
    expect(cues(moment({ proposal: true }), moment())).toEqual(["refuse"]);
  });
});

describe("cues of the mission", () => {
  it("sounds the alarm of each kind of crisis as it opens", () => {
    const opened = withMission({ crises: [crisis(1, "sandstorm"), crisis(2, "snake")], crisesOpened: 2 });
    expect(cues(moment(), opened)).toEqual(["alarmSandstorm", "alarmSnake"]);
    expect(cues(moment(), withMission({ crises: [crisis(1, "kit")], crisesOpened: 1 }))).toEqual(["alarmKit"]);
  });

  it("chimes a crisis Stéphane closed in time, and fails one MIRA took over or that ran out", () => {
    const open = withMission({ crises: [crisis(1, "snake")], crisesOpened: 1 });
    const closed = (
      reaction: { seconds: number; allowed: number },
      takeover: MissionState["vigilance"]["takeover"] = null,
    ) => withMission({ crisesOpened: 1, vigilance: { ...MORNING.vigilance, reactions: [reaction], takeover } });
    expect(cues(open, closed({ seconds: 5, allowed: 30 }))).toEqual(["resolved"]);
    expect(cues(open, closed({ seconds: 30, allowed: 30 }))).toContain("failed");
    const takeover = { crisis: 1, title: "", option: "", level: "tired" as const };
    expect(cues(open, closed({ seconds: 5, allowed: 30 }, takeover))).toEqual(["failed"]);
    expect(cues(open, withMission({ crisesOpened: 1 }))).toEqual(["failed"]);
  });

  it("ticks through the last seconds of a countdown, faster at the very end", () => {
    const left = (secondsLeft: number) => withMission({ crises: [crisis(1, "kit", secondsLeft)], crisesOpened: 1 });
    expect(cues(left(20), left(19))).toEqual([]);
    expect(cues(left(TICK_FROM + 0.5), left(TICK_FROM - 0.1))).toEqual(["tick"]);
    expect(cues(left(8.9), left(8.5))).toEqual([]);
    expect(cues(left(FAST_TICK_FROM - 0.4), left(FAST_TICK_FROM - 0.6))).toEqual(["tick"]);
    expect(cues(left(3.2), left(3.1))).toEqual([]);
    expect(cues(withMission({ crisesOpened: 1 }), left(9))).toEqual(["alarmKit"]);
  });

  it("leaves the last seconds to the alarm while no one has looked at the crisis", () => {
    const alert = { crisis: 1, kind: "kit" as const, acknowledged: false, secondsLeft: 9 };
    const left = (secondsLeft: number, acknowledged: boolean) => ({
      ...withMission({ crises: [crisis(1, "kit", secondsLeft)], crisesOpened: 1 }),
      alert: { ...alert, acknowledged, secondsLeft },
    });
    expect(cues(left(TICK_FROM + 0.5, false), left(TICK_FROM - 0.1, false))).toEqual([]);
    expect(cues(left(TICK_FROM + 0.5, true), left(TICK_FROM - 0.1, true))).toEqual(["tick"]);
  });

  it("repeats the alarm of its kind until the crisis is looked at, faster at the end, then a soft reminder", () => {
    const alert = { crisis: 1, kind: "sandstorm" as const, acknowledged: false, secondsLeft: 25 };
    expect(alarmPace(alert)).toEqual({ cue: "beepSandstorm", every: ALARM_EVERY });
    expect(alarmPace({ ...alert, kind: "snake", secondsLeft: TICK_FROM })).toEqual({
      cue: "beepSnake",
      every: HURRIED_ALARM_EVERY,
    });
    expect(alarmPace({ ...alert, kind: "kit" }).cue).toBe("beepKit");
    expect(alarmPace({ ...alert, acknowledged: true })).toEqual({ cue: "reminder", every: REMINDER_EVERY });
  });

  it("gives a soft notice for a new forecast only", () => {
    const forecast = { kind: "sandstorm" as const, day: 1, minute: 900, probability: 0.6 };
    expect(cues(moment(), withMission({ forecasts: [forecast] }))).toEqual(["forecast"]);
    expect(cues(withMission({ forecasts: [forecast] }), withMission({ forecasts: [{ ...forecast }] }))).toEqual([]);
  });

  it("follows the machines out and back, their batteries and their breakdowns", () => {
    expect(cues(moment(), machine("mule", { deployed: true }))).toEqual(["launch"]);
    expect(cues(moment(), machine("scout", { deployed: false }))).toEqual(["dock"]);
    expect(cues(moment(), machine("drone1", { battery: 19 }))).toEqual(["lowBattery"]);
    expect(cues(machine("drone1", { battery: 19 }), machine("drone1", { battery: 18 }))).toEqual([]);
    expect(cues(moment(), machine("mule", { status: "down" }))).toEqual(["breakdown"]);
    expect(cues(moment(), machine("mule", { status: "degraded" }))).toEqual(["lamp"]);
  });

  it("blips for each view photographed and plays a fanfare when an objective is done", () => {
    const shot = withMission({ survey: { ...MORNING.survey, shots: [1] } });
    expect(cues(moment(), shot)).toEqual(["mapBlip"]);
    const objectives = MORNING.objectives.map((objective, rank) => ({ ...objective, done: rank === 0 }));
    expect(cues(moment(), withMission({ objectives }))).toEqual(["fanfare"]);
    expect(cues(withMission({ objectives }), withMission({ objectives }))).toEqual([]);
  });

  it("hands over to MIRA as vigilance drops or as she flies, and back when Stéphane takes the stick", () => {
    const idle = withMission({ vigilance: { ...MORNING.vigilance, idleSeconds: 1000 } });
    expect(cues(moment(), idle)).toEqual(["handover"]);
    expect(cues(idle, moment())).toEqual(["takeBack"]);
    const flown = withMission({ survey: { ...MORNING.survey, autopilot: { mode: "mira" } } });
    expect(cues(moment(), flown)).toEqual(["handover"]);
  });

  it("falls to dusk as the evening fades to black, rises to dawn as the new day fades in", () => {
    expect(cues(moment(), moment({ evening: "fadingOut" }))).toEqual(["dusk"]);
    expect(cues(moment({ evening: "recap" }), moment({ evening: "waiting" }))).toEqual([]);
    expect(cues(moment({ evening: "waiting" }), withMission({ day: 2, minute: 300 }))).toEqual([]);
    expect(cues(moment({ evening: "title" }), moment({ evening: "fadingIn" }))).toEqual(["dawn"]);
    expect(cues(moment({ evening: "title" }), moment())).toEqual(["dawn"]);
  });

  it("types MIRA's recap of the day key by key", () => {
    expect(cues(moment({ evening: "recap", recapTyped: 3 }), moment({ evening: "recap", recapTyped: 4 }))).toEqual([
      "miraKey",
    ]);
    expect(cues(moment({ evening: "recap", recapTyped: 4 }), moment({ evening: "recap", recapTyped: 4 }))).toEqual([]);
  });

  it("ends on the outcome", () => {
    expect(cues(moment(), withMission({ outcome: "lost" }))).toEqual(["lost"]);
    expect(cues(moment(), withMission({ outcome: "won" }))).toEqual(["won"]);
    expect(cues(withMission({ outcome: "won" }), withMission({ outcome: "won" }))).toEqual([]);
  });

  it("raises none of them across a restart of the mission", () => {
    const later = withMission({ day: 3, crisesOpened: 4, crises: [crisis(4, "kit")] });
    expect(cues(later, moment())).toEqual([]);
    expect(cues(withMission({ day: 2 }), moment({ paused: true }))).toEqual(["pause"]);
    expect(cues(withMission({ day: 2 }), moment({ evening: "title" }))).toEqual([]);
  });
});

describe("orderCue", () => {
  const ordered = (command: Parameters<typeof applyCommand>[1], mission = MORNING) =>
    orderCue(command, mission, applyCommand(mission, command));

  it("clicks a switch, clacks a lever, pushes a button", () => {
    expect(ordered({ type: "standby", device: "lab", standby: true })).toBe("switch");
    expect(ordered({ type: "foldPanels", folded: true })).toBe("lever");
    expect(ordered({ type: "brakeTurbines", braked: true })).toBe("lever");
    expect(ordered({ type: "generator", on: true })).toBe("lever");
    expect(ordered({ type: "deploy", machine: "mule", deployed: true })).toBe("button");
  });

  it("clacks the levers of the economy mode and of the storm shelter", () => {
    expect(ordered({ type: "economy", on: true })).toBe("lever");
    expect(ordered({ type: "shelter", on: true })).toBe("lever");
  });

  it("buzzes an order that cannot be carried out", () => {
    expect(ordered({ type: "repair", machine: "mule" })).toBe("refusal");
    const over = { ...MORNING, outcome: "lost" as const };
    expect(ordered({ type: "generator", on: true }, over)).toBe("refusal");
  });

  it("leaves the other orders to the cues of what they change", () => {
    expect(ordered({ type: "autopilot", autopilot: null })).toBeNull();
  });

  it("tells a refused order", () => {
    expect(isRefused({ type: "generator", on: true }, MORNING, MORNING)).toBe(true);
    expect(isRefused({ type: "generator", on: true }, MORNING, { ...MORNING })).toBe(false);
  });
});

describe("keyCue", () => {
  it("clicks the keys of the Minitel and turns the servo of the drone camera", () => {
    expect(keyCue("Screen_Minitel", "a", "KeyQ")).toBe("playerKey");
    expect(keyCue("Screen_Drone", "v", "KeyV")).toBe("servo");
    expect(keyCue("Screen_Drone", "&", "Digit1")).toBe("servo");
    expect(keyCue("Screen_Drone", "z", "KeyW")).toBeNull();
    expect(keyCue("Screen_Alerts", "1", "Digit1")).toBeNull();
  });
});
