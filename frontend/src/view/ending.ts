import { score } from "../game/mission";
import { type LossReason, type MissionState, RAID_DAYS } from "../game/state";

export const ENDING_FIELDS = ["title", "reason", "objectives", "score"] as const;
export type EndingField = (typeof ENDING_FIELDS)[number];

const LOSS_REASONS: Readonly<Record<LossReason, string>> = {
  water: "Plus d'eau : Stéphane s'est effondré, déshydraté.",
  heat: "Coup de chaleur : Stéphane a atteint 40 °C dans le cockpit.",
};

function reasonOf(mission: MissionState): string {
  if (mission.outcome === "won") {
    return `Stéphane a tenu les ${RAID_DAYS} jours du raid Dune 7.`;
  }
  const cause = mission.lossReason === null ? "La mission est interrompue." : LOSS_REASONS[mission.lossReason];
  return `${cause} Jour ${mission.day} / ${RAID_DAYS}.`;
}

/** Text of the end screen, all empty while the mission runs. */
export function endingTexts(mission: MissionState): Readonly<Record<EndingField, string>> {
  if (mission.outcome === "running") {
    return { title: "", reason: "", objectives: "", score: "" };
  }
  const done = mission.objectives.filter((objective) => objective.done).length;
  return {
    title: mission.outcome === "won" ? "Mission accomplie" : "Mission échouée",
    reason: reasonOf(mission),
    objectives: `Objectifs remplis : ${done} / ${mission.objectives.length}`,
    score: `Score ${score(mission)}`,
  };
}
