import { DAY_START, type MissionState, RAID_DAYS } from "../game/state";
import { dayRecap } from "../mira/recap";
import { minitelText } from "../mira/reply";
import { formatClock } from "./hud";

/**
 * Where the black screen between two days stands: the day under way, the picture fading to black, MIRA typing her
 * recap, the recap waiting for the explorer, the title of the new day, and the picture fading in.
 */
export type NightfallPhase = "day" | "fadingOut" | "recap" | "waiting" | "title" | "fadingIn";

export interface Nightfall {
  readonly phase: NightfallPhase;
  /** Real seconds since the phase began. */
  readonly seconds: number;
  /** The end of a day: the mission waits for it and every key goes to it. The title that opens a day does not hold. */
  readonly evening: boolean;
  /** Lines of MIRA's recap, typed one character after another. */
  readonly recap: readonly string[];
  /** What the screen asks once the recap is typed. */
  readonly prompt: string;
  /** The new day on black: its number and hour, then its objective. */
  readonly title: readonly string[];
}

/** What the black screen shows. */
export interface NightfallView {
  readonly shown: boolean;
  /** Opacity of the black, from 0, the picture, to 1. */
  readonly black: number;
  /** The lines of the recap typed so far, the last one maybe half typed. */
  readonly lines: readonly string[];
  /** Characters of the recap typed so far. */
  readonly typed: number;
  readonly prompt: string;
  readonly title: readonly string[];
}

/** Real seconds the picture takes to fade out or in. */
export const FADE_SECONDS = 1.5;
/** Real seconds the title of the new day stays on black. */
export const TITLE_SECONDS = 2.5;
/** Pace MIRA types her recap at, readable and not too slow. */
export const CHARS_PER_SECOND = 50;

/** The day under way: nothing on the screen. */
export const DAYLIGHT: Nightfall = { phase: "day", seconds: 0, evening: false, recap: [], prompt: "", title: [] };

const NEXT: Readonly<Record<NightfallPhase, NightfallPhase>> = {
  day: "day",
  fadingOut: "recap",
  recap: "waiting",
  waiting: "waiting",
  title: "fadingIn",
  fadingIn: "day",
};

function recapLength(nightfall: Nightfall): number {
  return nightfall.recap.reduce((sum, line) => sum + line.length, 0) / CHARS_PER_SECOND;
}

/** Real seconds a phase lasts by itself: the day and the wait for the explorer last until something else ends them. */
function phaseSeconds(nightfall: Nightfall): number {
  const lengths: Readonly<Record<NightfallPhase, number>> = {
    day: Infinity,
    fadingOut: FADE_SECONDS,
    recap: recapLength(nightfall),
    waiting: Infinity,
    title: TITLE_SECONDS,
    fadingIn: FADE_SECONDS,
  };
  return lengths[nightfall.phase];
}

/** The title of a day on black: its number and the hour of dawn, then its objective if it has one. */
function titleOf(mission: MissionState, day: number): string[] {
  const objective = mission.objectives.find((item) => item.day === day);
  const heading = `JOUR ${day} / ${RAID_DAYS} · ${formatClock(DAY_START)}`;
  return objective ? [heading, minitelText(objective.label)] : [heading];
}

/** The end of a day, from the mission at its dawn and at its dusk: the picture starts fading to black. */
export function nightfall(dawn: MissionState, dusk: MissionState): Nightfall {
  return {
    phase: "fadingOut",
    seconds: 0,
    evening: true,
    recap: dayRecap(dawn, dusk),
    prompt: `ESPACE OU CLIC : JOUR ${dusk.day + 1}`,
    title: titleOf(dusk, dusk.day + 1),
  };
}

/** The title that opens a day, the raid's first or one played again, before the picture fades in. */
export function daybreak(mission: MissionState): Nightfall {
  return { ...DAYLIGHT, phase: "title", title: titleOf(mission, mission.day) };
}

/** The sequence some real seconds later. It goes through as many phases as the seconds allow, and waits for a key. */
export function runNightfall(nightfall: Nightfall, seconds: number): Nightfall {
  const length = phaseSeconds(nightfall);
  if (seconds <= 0 || length === Infinity) {
    return nightfall;
  }
  const elapsed = nightfall.seconds + seconds;
  if (elapsed < length) {
    return { ...nightfall, seconds: elapsed };
  }
  const next = NEXT[nightfall.phase];
  if (next === "day") {
    return DAYLIGHT;
  }
  return runNightfall({ ...nightfall, phase: next, seconds: 0 }, elapsed - length);
}

/** A key or a click: the first shows the whole recap at once, the next one goes on to the new day. */
export function pressNightfall(nightfall: Nightfall): Nightfall {
  if (nightfall.phase === "recap") {
    return { ...nightfall, phase: "waiting", seconds: 0 };
  }
  return nightfall.phase === "waiting" ? { ...nightfall, phase: "title", seconds: 0 } : nightfall;
}

/** True when the night goes by between two steps of the sequence: the mission moves on to the next dawn then. */
export function dawnBreaks(before: Nightfall, after: Nightfall): boolean {
  return before.phase === "waiting" && after.phase === "title";
}

/** True while the end of a day holds the mission clock and takes every key and click. */
export function holdsGame(nightfall: Nightfall): boolean {
  return nightfall.evening && nightfall.phase !== "day";
}

/** The recap typed so far: whole lines, then the one being typed. */
function typedLines(recap: readonly string[], characters: number): string[] {
  const lines: string[] = [];
  let left = characters;
  for (const line of recap) {
    if (left <= 0) {
      break;
    }
    lines.push(line.slice(0, left));
    left -= line.length;
  }
  return lines;
}

function linesOf(nightfall: Nightfall): readonly string[] {
  if (nightfall.phase === "recap") {
    return typedLines(nightfall.recap, Math.floor(nightfall.seconds * CHARS_PER_SECOND));
  }
  return nightfall.phase === "waiting" ? nightfall.recap : [];
}

function blackOf({ phase, seconds }: Nightfall): number {
  if (phase === "fadingOut") {
    return seconds / FADE_SECONDS;
  }
  if (phase === "fadingIn") {
    return 1 - seconds / FADE_SECONDS;
  }
  return phase === "day" ? 0 : 1;
}

/** What the black screen shows at a step of the sequence. */
export function nightfallView(nightfall: Nightfall): NightfallView {
  const { phase } = nightfall;
  const lines = linesOf(nightfall);
  return {
    shown: phase !== "day",
    black: blackOf(nightfall),
    lines,
    typed: lines.reduce((sum, line) => sum + line.length, 0),
    prompt: phase === "waiting" ? nightfall.prompt : "",
    title: phase === "title" || phase === "fadingIn" ? nightfall.title : [],
  };
}
