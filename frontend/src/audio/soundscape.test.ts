import { describe, expect, it } from "vitest";
import { type MissionState, startMission } from "../game/state";
import {
  APPROACH_MINUTES,
  AUTOPILOT_PACE,
  DULL,
  HEART_BPM,
  EVENING_DUCK,
  PAUSE_DUCK,
  ROOM_FOCUSED_LEVEL,
  ROTOR_CLIMB_PITCH,
  ROTOR_SPEED_PITCH,
  soundscape,
  stormApproach,
} from "./soundscape";

const MORNING = startMission(2019);

function heard(mission: MissionState = MORNING, focused: string | null = null, paused = false) {
  return soundscape({ mission, focused: focused as never, paused });
}

function crisis(kind: "sandstorm" | "snake") {
  return { id: 1, kind, title: "", options: [], secondsLeft: 30 };
}

describe("soundscape", () => {
  it("hums in the cockpit, louder with a screen in full view, the tubes whining with it", () => {
    expect(heard().layers.hum.level).toBe(1);
    expect(heard(MORNING, "Screen_Alerts").layers.hum.level).toBe(ROOM_FOCUSED_LEVEL);
    expect(heard().layers.whine.level).toBe(1);
    const dark = { ...MORNING, devices: { ...MORNING.devices, monitors: { ...MORNING.devices.monitors, standby: true } } };
    expect(heard(dark).layers.whine.level).toBe(0);
  });

  it("lets the wind follow its speed and roar with the sand while a storm blows", () => {
    const calm = heard().layers;
    const noon = heard({ ...MORNING, minute: 14 * 60 }).layers;
    expect(noon.wind.level).toBeGreaterThan(calm.wind.level);
    expect(noon.wind.tone).toBeGreaterThan(calm.wind.tone);
    expect(calm.sand.level).toBe(0);
    const storm = heard({ ...MORNING, storm: { day: 1, until: 600 } }).layers;
    expect(storm.wind.level).toBe(1);
    expect(storm.sand.level).toBe(1);
  });

  it("raises the wind as a forecast storm comes closer, and fully while its crisis is open", () => {
    const at = (minute: number) => ({
      ...MORNING,
      minute: 600,
      forecasts: [{ kind: "sandstorm" as const, day: 1, minute, probability: 0.5 }],
    });
    expect(stormApproach({ mission: at(600 + APPROACH_MINUTES), focused: null, paused: false })).toBe(0);
    expect(stormApproach({ mission: at(630), focused: null, paused: false })).toBeCloseTo(0.75);
    expect(stormApproach({ mission: at(500), focused: null, paused: false })).toBe(0);
    expect(stormApproach({ mission: { ...at(630), day: 2 }, focused: null, paused: false })).toBe(0);
    expect(heard(at(630)).layers.wind.level).toBeGreaterThan(heard().layers.wind.level);
    expect(heard(at(630)).layers.sand.level).toBeGreaterThan(0);
    expect(stormApproach({ mission: { ...MORNING, crises: [crisis("sandstorm")] }, focused: null, paused: false })).toBe(1);
    expect(stormApproach({ mission: { ...MORNING, crises: [crisis("snake")] }, focused: null, paused: false })).toBe(0);
  });

  it("blows the climate fan while it runs, and lets the silence tell when it stops", () => {
    expect(heard().layers.climate.level).toBe(1);
    const off = { ...MORNING, devices: { ...MORNING.devices, climate: { ...MORNING.devices.climate, standby: true } } };
    expect(heard(off).layers.climate.level).toBe(0);
    expect(heard({ ...MORNING, resources: { ...MORNING.resources, energy: 0 } }).layers.climate.level).toBe(0);
  });

  it("drones with the generator while it runs", () => {
    expect(heard().layers.generator.level).toBe(0);
    expect(heard({ ...MORNING, camp: { ...MORNING.camp, generatorOn: true } }).layers.generator.level).toBe(1);
  });

  it("buzzes the rotors on the drone screen while a drone flies, higher as it speeds and climbs", () => {
    expect(heard().layers.rotor.level).toBe(0);
    expect(heard(MORNING, "Screen_Drone").layers.rotor).toEqual({ level: 1, pitch: 1, tone: 1 });
    const pushed = { ...MORNING, survey: { ...MORNING.survey, drone: "drone1" as const, thrust: -1 as const, climb: 1 as const } };
    expect(heard(pushed, "Screen_Drone").layers.rotor.pitch).toBeCloseTo(1 + ROTOR_SPEED_PITCH + ROTOR_CLIMB_PITCH);
    const flown = { ...MORNING, survey: { ...MORNING.survey, drone: "drone1" as const, autopilot: { mode: "map" as const } } };
    expect(heard(flown, "Screen_Drone").layers.rotor.pitch).toBeCloseTo(1 + ROTOR_SPEED_PITCH * AUTOPILOT_PACE);
    const grounded = { ...MORNING, machines: { ...MORNING.machines, drone1: { ...MORNING.machines.drone1, deployed: false } } };
    expect(heard(grounded, "Screen_Drone").layers.rotor.level).toBe(0);
  });

  it("brings in a heartbeat as the body nears a heat stroke", () => {
    expect(heard().heart.level).toBe(0);
    const hot = (temperature: number) => heard({ ...MORNING, explorer: { ...MORNING.explorer, temperature } }).heart;
    expect(hot(39.25).level).toBeCloseTo(0.5);
    expect(hot(40)).toEqual({ level: 1, bpm: HEART_BPM.racing });
  });

  it("dulls the mix as vigilance drops", () => {
    expect(heard().dull).toBe(DULL.open);
    const idle = { ...MORNING, vigilance: { ...MORNING.vigilance, idleSeconds: 1000 } };
    expect(heard(idle).dull).toBeLessThan(DULL.open);
    expect(heard(idle).dull).toBeGreaterThan(DULL.closed);
  });

  it("hushes everything under the pause menu", () => {
    expect(heard().duck).toBe(1);
    expect(heard(MORNING, null, true).duck).toBe(PAUSE_DUCK);
  });

  it("hushes less while the black screen of the evening holds the game, the menu still more", () => {
    const place = { mission: MORNING, focused: null, paused: false, held: true };
    expect(soundscape(place).duck).toBe(EVENING_DUCK);
    expect(soundscape({ ...place, paused: true }).duck).toBe(PAUSE_DUCK);
  });
});
