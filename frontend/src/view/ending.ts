import { type LossReason, type MissionState, RAID_DAYS } from "../game/state";
import { SITE_IDS } from "../game/sites";
import { territoryShare } from "../game/territory";
import { raidRecap } from "../mira/recap";
import { digitOf } from "./pause";

export const ENDING_FIELDS = ["title", "reason", "exploration", "hint"] as const;
export type EndingField = (typeof ENDING_FIELDS)[number];

/** What an entry of the end screen does: play the lost day again from its dawn, or the raid from the start. */
export type EndingChoice = "day" | "raid";

export interface EndingEntry {
  readonly choice: EndingChoice;
  /** The digit that picks it. */
  readonly key: string;
  readonly label: string;
}

const LOSS_REASONS: Readonly<Record<LossReason, string>> = {
  water: "Plus d'eau : Stéphane s'est effondré, déshydraté.",
  heat: "Coup de chaleur : Stéphane a atteint 40 °C dans le cockpit.",
};

function reasonOf(mission: MissionState): string {
  const cause = mission.lossReason === null ? "La mission est interrompue." : LOSS_REASONS[mission.lossReason];
  return `${cause} Jour ${mission.day} / ${RAID_DAYS}.`;
}

/** How much of the territory the raid revealed, and its sites found. */
function explorationOf(mission: MissionState): string {
  const share = Math.floor(territoryShare(mission) * 100);
  return `Exploration : ${mission.exploration.found.length} / ${SITE_IDS.length} sites, ${share} % du territoire`;
}

/** Text of the end screen, all empty while the mission runs. */
export function endingTexts(mission: MissionState): Readonly<Record<EndingField, string>> {
  if (mission.outcome === "running") {
    return { title: "", reason: "", exploration: "", hint: "" };
  }
  if (mission.outcome === "won") {
    return {
      title: `RAID TERMINE · ${RAID_DAYS} JOURS DANS LE NAMIB`,
      reason: `Stéphane a tenu les ${RAID_DAYS} jours du raid Dune 7.`,
      exploration: explorationOf(mission),
      hint: "Dernier rapport de MIRA :",
    };
  }
  return {
    title: "Stéphane n'a pas tenu",
    reason: reasonOf(mission),
    exploration: explorationOf(mission),
    hint: `Le jour ${mission.day} peut reprendre à l'aube, comme il était.`,
  };
}

/** What the end screen offers: the lost day or the raid again, or once won, the raid again. */
export function endingEntries(mission: MissionState): readonly EndingEntry[] {
  if (mission.outcome === "won") {
    return [{ choice: "raid", key: "1", label: "Rejouer" }];
  }
  if (mission.outcome === "lost") {
    return [
      { choice: "day", key: "1", label: `Recommencer le jour ${mission.day}` },
      { choice: "raid", key: "2", label: "Recommencer le raid" },
    ];
  }
  return [];
}

/** What a key picks on the end screen, by its `KeyboardEvent.code`: nothing while the mission runs, or for another key. */
export function endingChoiceOf(mission: MissionState, code: string): EndingChoice | null {
  const digit = digitOf(code);
  return endingEntries(mission).find(({ key }) => key === digit)?.choice ?? null;
}

/** MIRA's last recap once the raid is won, with the days played again; nothing otherwise. */
export function endingRecap(mission: MissionState, restarts: number): readonly string[] {
  return mission.outcome === "won" ? raidRecap(mission, restarts) : [];
}
