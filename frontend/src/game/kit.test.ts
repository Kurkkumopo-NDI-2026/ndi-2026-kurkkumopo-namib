import { describe, expect, it } from "vitest";
import { checkKit, fixKit, KIT_CHECK_MINUTE, KIT_FIX_MINUTES, KIT_LEFT_PACE, kitReport, kitTitle, workPace } from "./kit";
import { draw } from "./random";
import { KIT_ITEMS, type KitCheck, type KitItem, type MissionState, startMission } from "./state";

/** The mission at the check of the first morning, with an item found faulty. */
function faulty(item: KitItem | null, kit: Partial<KitCheck> = {}): MissionState {
  const state = { ...startMission(1), minute: KIT_CHECK_MINUTE };
  return { ...state, kit: { ...state.kit, day: 1, faulty: item, level: 34, leavesAt: KIT_CHECK_MINUTE, ...kit } };
}

function checks(seeds: number): KitCheck[] {
  return Array.from({ length: seeds }, (_, seed) => checkKit({ ...startMission(seed), minute: KIT_CHECK_MINUTE }).kit);
}

describe("checkKit", () => {
  it("checks every item of the kit on the day, with two draws", () => {
    const state = checkKit({ ...startMission(2019), minute: KIT_CHECK_MINUTE });
    expect(state.kit).toMatchObject({ day: 1, checked: KIT_ITEMS, fixed: false, leavesAt: KIT_CHECK_MINUTE });
    expect(state.seed).toBe(draw(draw(2019).seed).seed);
  });

  it("finds a faulty item about one morning in two, any of them", () => {
    const found = checks(200).filter(({ faulty }) => faulty !== null);
    expect(found.length).toBeGreaterThan(70);
    expect(found.length).toBeLessThan(130);
    expect(new Set(found.map(({ faulty }) => faulty))).toEqual(new Set(KIT_ITEMS));
  });

  it("finds a faulty item from 10 to 59 % charged, and a complete kit full", () => {
    const all = checks(200);
    const levels = all.filter(({ faulty }) => faulty !== null).map(({ level }) => level);
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...levels)).toBeLessThan(60);
    expect(all.filter(({ faulty }) => faulty === null).every(({ level }) => level === 100)).toBe(true);
  });
});

describe("kitTitle", () => {
  it("names the alert after the faulty item and its level", () => {
    expect(kitTitle(faulty("beacon"))).toBe("BALISE : PILE A 34 %");
    expect(kitTitle(faulty("water"))).toBe("EAU : GOURDES A 34 %");
    expect(kitTitle(faulty("radio"))).toBe("RADIO : BATTERIE A 34 %");
    expect(kitTitle(faulty("phone"))).toBe("TELEPHONE SAT : BATTERIE A 34 %");
    expect(kitTitle(faulty("connectors"))).toBe("CONNECTIQUE : CABLE DE CHARGE INADAPTE");
  });

  it("falls back on a plain alert without a faulty item", () => {
    expect(kitTitle(faulty(null))).toBe("PAQUETAGE INCOMPLET");
  });
});

describe("kitReport", () => {
  it("waits for the check of the day", () => {
    expect(kitReport(startMission(1))).toEqual({ text: "Paquetage : contrôle au lever du jour", faulty: false });
  });

  it("names the faulty item until it is fixed", () => {
    expect(kitReport(faulty("beacon"))).toEqual({ text: "Paquetage : BALISE : PILE A 34 %", faulty: true });
    const fixed = faulty("beacon", { checked: KIT_ITEMS, fixed: true });
    expect(kitReport(fixed)).toEqual({ text: "Paquetage vérifié : 5 / 5", faulty: false });
  });

  it("says the kit is complete when nothing is faulty", () => {
    expect(kitReport(faulty(null, { checked: KIT_ITEMS }))).toEqual({ text: "Paquetage vérifié : 5 / 5", faulty: false });
  });
});

describe("fixKit", () => {
  it("fixes the item from the stores it needs, and the sortie leaves later", () => {
    const before = faulty("radio").resources;
    const fixed = fixKit(faulty("radio"));
    expect(fixed.kit).toMatchObject({ fixed: true, leavesAt: KIT_CHECK_MINUTE + KIT_FIX_MINUTES });
    expect(fixed.resources).toEqual({ ...before, energy: before.energy - 0.5 });
    expect(fixKit(faulty("water")).resources.water).toBe(before.water - 1);
    expect(fixKit(faulty("beacon")).resources.energy).toBeCloseTo(before.energy - 0.2);
    expect(fixKit(faulty("connectors")).resources.parts).toBe(before.parts - 1);
  });

  it("changes nothing without the stores for it, or without a faulty item", () => {
    const state = faulty("connectors");
    const noParts = { ...state, resources: { ...state.resources, parts: 0 } };
    expect(fixKit(noParts)).toBe(noParts);
    const complete = faulty(null);
    expect(fixKit(complete)).toBe(complete);
  });
});

describe("workPace", () => {
  it("keeps the usual pace with a complete kit, or a check of another day", () => {
    expect(workPace(faulty(null))).toBe(1);
    expect(workPace({ ...faulty("radio"), day: 2 })).toBe(1);
    expect(workPace(startMission(1))).toBe(1);
  });

  it("slows the work of the day when the sortie leaves with a faulty item", () => {
    expect(workPace(faulty("radio"))).toBe(KIT_LEFT_PACE);
  });

  it("stops the work while the item is fixed, then goes on as usual", () => {
    const fixed = fixKit(faulty("radio"));
    expect(workPace(fixed)).toBe(0);
    expect(workPace({ ...fixed, minute: KIT_CHECK_MINUTE + KIT_FIX_MINUTES })).toBe(1);
  });
});
