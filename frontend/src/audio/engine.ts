import type { Command } from "../game/commands";
import { type MissionState, startMission } from "../game/state";
import {
  alarm,
  type Conversation,
  handOver,
  pressKey,
  speak,
  startConversation,
  tick,
  typingOf,
} from "../mira/conversation";
import { SCREEN_PAGES } from "../scene/screens";
import type { FocusTarget } from "../view/focus";
import type { NightfallPhase } from "../view/nightfall";
import { type Alert, alarmPace, cues, keyCue, type Moment, orderCue } from "./cues";
import { createPlayer, type Player, type SoundContext } from "./player";
import { type CueId, RECIPES } from "./recipes";
import { loadSettings, outputGain, type SoundKnob, type SoundSettings, saveSettings, type Store, turn } from "./settings";
import { soundscape } from "./soundscape";

/** The key that mutes and brings back the sound while playing, by its `KeyboardEvent.code`. */
export const MUTE_CODE = "KeyM";

/** What the page tells the sound of each frame besides the mission and the view. */
export interface PageState {
  readonly paused: boolean;
  /** An order proposed by MIRA or the QG is shown. */
  readonly proposal: boolean;
  /** The crisis waiting for an answer, or `null`. */
  readonly alert: Alert | null;
  /** Where the black screen of the evening stands, "day" outside of it. */
  readonly evening: NightfallPhase;
  /** Characters of MIRA's recap of the day typed so far on that black screen. */
  readonly recapTyped: number;
}

/** The sound of the game, fed once per frame. */
export interface Sound {
  /** Opens or resumes the audio on a gesture of the player: browsers keep it silent until one. */
  wake(): void;
  /** One frame at a time of play, in seconds: the soundscape follows, and what changed raises its cues. */
  hear(seconds: number, mission: MissionState, view: { readonly focused: FocusTarget }, page: PageState): void;
  /** MIRA writes sentences on the Minitel. */
  say(sentences: readonly string[]): void;
  /** An alert wipes the Minitel, blinks, then MIRA writes the sentences about it. */
  alert(sentences: readonly string[]): void;
  /** A message the explorer sent on the Minitel, and whether someone else will answer it later. */
  sent(text: string, claimed: boolean): void;
  /** A key a screen in full view took. */
  key(focused: FocusTarget, key: string, code: string): void;
  /** An order carried out from the cockpit, with the mission before and after it. */
  order(command: Command, before: MissionState, after: MissionState): void;
  adjust(knob: SoundKnob): void;
  settings(): SoundSettings;
}

/**
 * The sound of the game on the context `open` makes on the first gesture, silent where it makes none, with its
 * settings kept in `store`. The Minitel is followed through what is said and sent on it, the way the tube itself
 * types it out.
 */
export function createSound(open: () => SoundContext | null, store: Store): Sound {
  let settings = loadSettings(store);
  let context: SoundContext | null = null;
  let player: Player | null = null;
  let tried = false;
  let now = 0;
  /** The mission as last heard: what MIRA answers from on the Minitel. */
  let mission = startMission(0);
  let minitel: Conversation = startConversation(SCREEN_PAGES.Screen_Minitel.lines);
  let previous: Moment | null = null;
  let ordered = false;
  let nextBeat = 0;
  /** The crisis waiting and whether it was looked at, as last heard, and when its alarm sounds again. */
  let ringing = "";
  let nextAlarm = 0;

  const play = (cue: CueId | null, share = 1): void => {
    if (player && cue) {
      player.play(RECIPES[cue], share);
    }
  };

  /** The heartbeat, at its own pace, while the body is hot. */
  const beat = (level: number, bpm: number): void => {
    if (level > 0 && now >= nextBeat) {
      play("heartbeat", level);
      nextBeat = now + 60 / bpm;
    }
  };

  /**
   * The alarm of a crisis waiting, at its own pace. It first sounds as the crisis opens, and is first reminded of once
   * looked at, a whole pace later.
   */
  const ring = (alert: Alert | null, paused: boolean): void => {
    const key = alert ? `${alert.crisis} ${alert.acknowledged}` : "";
    if (key !== ringing) {
      ringing = key;
      nextAlarm = alert ? now + alarmPace(alert).every : 0;
      return;
    }
    if (alert && !paused && now >= nextAlarm) {
      const { cue, every } = alarmPace(alert);
      play(cue);
      nextAlarm = now + every;
    }
  };

  return {
    wake() {
      if (!tried) {
        tried = true;
        context = open();
        player = context && createPlayer(context);
      }
      if (context?.state === "suspended") {
        // Refused outside a gesture: the next gesture tries again.
        context.resume().catch(() => undefined);
      }
    },
    hear(seconds, current, view, page) {
      now = seconds;
      mission = current;
      // A question waiting on the Minitel holds back the vigilance check, as on the tube.
      minitel = page.proposal ? minitel : tick(minitel, seconds);
      const moment: Moment = {
        mission: current,
        focused: view.focused,
        paused: page.paused,
        proposal: page.proposal,
        minitel: typingOf(minitel, seconds),
        ordered,
        alert: page.alert,
        evening: page.evening,
        recapTyped: page.recapTyped,
      };
      const raised = previous ? cues(previous, moment) : [];
      previous = moment;
      ordered = false;
      if (!player) {
        return;
      }
      const held = page.evening !== "day";
      const scape = soundscape({ mission: current, focused: view.focused, paused: page.paused, held });
      player.mix(scape, outputGain(settings));
      for (const cue of raised) {
        play(cue);
      }
      beat(scape.heart.level, scape.heart.bpm);
      ring(page.alert, page.paused);
    },
    say(sentences) {
      minitel = speak(minitel, sentences, now);
    },
    alert(sentences) {
      minitel = alarm(minitel, sentences, now);
    },
    sent(text, claimed) {
      const drafted = { ...minitel, draft: text };
      minitel = claimed ? handOver(drafted, now) : pressKey(drafted, "Enter", now, mission);
    },
    key(focused, key, code) {
      play(keyCue(focused, key, code));
    },
    order(command, before, after) {
      const cue = orderCue(command, before, after);
      ordered ||= cue !== "refusal";
      play(cue);
    },
    adjust(knob) {
      settings = turn(settings, knob);
      saveSettings(store, settings);
    },
    settings: () => settings,
  };
}
