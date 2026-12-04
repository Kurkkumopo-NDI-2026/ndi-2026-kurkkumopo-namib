import { describe, expect, it } from "vitest";
import { type MissionState, startMission } from "../game/state";
import { discoveryLines, discoveryNote } from "./discovery";

const start = startMission(1);
const found: MissionState = {
  ...start,
  exploration: { ...start.exploration, found: [{ site: "arch", day: 1, minute: start.minute }] },
};

describe("discoveryNote", () => {
  it("names the site discovered last while it is news, and nothing otherwise", () => {
    expect(discoveryNote(found)).toEqual(["DECOUVERTE : ARCHE DE PIERRE"]);
    expect(discoveryNote(start)).toEqual([]);
  });
});

describe("discoveryLines", () => {
  it("has MIRA name each new site and say what it is, in plain capitals", () => {
    expect(discoveryLines(start, found)).toEqual([
      "DECOUVERTE : ARCHE DE PIERRE.",
      "UNE ARCHE DE GRES SCULPTEE PAR LE VENT, AU PIED DE L'INSELBERG.",
    ]);
    expect(discoveryLines(found, found)).toEqual([]);
  });
});
