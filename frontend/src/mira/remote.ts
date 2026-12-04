import type { Command } from "../game/commands";
import { compare } from "../game/projection";
import type { MissionState } from "../game/state";
import { clip, shout } from "../view/pages";
import { WAITING } from "./conversation";
import {
  createGateway,
  type Delay,
  type Exchange,
  type Fetcher,
  type Gateway,
  type GatewayReply,
  HISTORY_EXCHANGES,
} from "./gateway";
import { browserSocket, type Connect, createLink, linkUrl, type ToolResult } from "./link";
import {
  ADVICE_NAMES,
  type Advice,
  answerProposal,
  hasRoom,
  NO_PROPOSALS,
  type ProposalPanel,
  type ProposalSource,
  proposalPanel,
  propose,
  runProposals,
  withdraw,
} from "./proposals";
import { briefLines, outcomeLines } from "./crisisBrief";
import { effectLines, optionCosts } from "./projectionText";
import { minitelText, reply } from "./reply";
import { missionSnapshot } from "./snapshot";
import { countdownText, type Suggestion } from "./suggestions";
import {
  type Args,
  linkRefusal,
  type Order,
  orderLabel,
  orderRefusal,
  PROJECT_TOOL,
  projectOrder,
  runHeadquartersTool,
  runTool,
  type ToolCommand,
} from "./tools";
import { listen, SILENT_VOICE } from "./voice";

/** What the remote side needs of the game. */
export interface RemoteGame {
  mission(): MissionState;
  /** Carries out an order as if given from the cockpit. */
  dispatch(command: Command): void;
  /** MIRA writes sentences on the Minitel, uppercase without accents. */
  say(lines: readonly string[]): void;
  tutorialRunning(): boolean;
}

/** How the game reaches the network and time: the browser's, or fakes in tests. */
export interface Wires {
  readonly fetch: Fetcher;
  readonly connect: Connect;
  readonly delay: Delay;
}

/** MIRA through the gateway of the backend and the link of the QG, with the orders they propose to Stéphane. */
export interface Remote {
  /** True when it takes on itself the answer to a question MIRA has no scripted answer for. */
  claims(text: string): boolean;
  /** A message sent to MIRA, with whether it was claimed: a claimed one is answered here, later. */
  hear(text: string, claimed: boolean): void;
  /** Opens the link of the QG, once. */
  start(): void;
  /** Forgets the proposals and the answers on their way: the mission starts over. */
  restart(): void;
  /** Lets the proposals arrive and expire, at a time in seconds of play. */
  run(now: number): void;
  /**
   * MIRA's suggestions as they stand, at the time of the last `run`: she brings up the new ones, an order as a proposal
   * each also written on the Minitel, and takes back the ones that are over. With no proposal shown, the panel shows
   * the most pressing of the ones without an order, the next step of the day, for as long as it stands.
   */
  advise(suggestions: readonly Suggestion[]): void;
  /** Stéphane accepts or refuses the proposal shown. False when none is. */
  answer(accepted: boolean): boolean;
  /**
   * A key by its `KeyboardEvent.code`: O accepts the proposal shown and N refuses it wherever they come, as no screen
   * but the Minitel uses them; 1 and 2 as well when `seated`, as a screen in full view may use the digits. False when
   * it did neither.
   */
  press(code: string, seated: boolean): boolean;
  panel(): RemotePanel;
  /** The state of the link for the pause menu, or `null` without a backend. */
  linkStatus(): string | null;
}

/** The panel of the proposal shown, with what the order would change by tonight, or else MIRA's hint. */
export interface RemotePanel extends ProposalPanel {
  /** One or two short lines, empty when no proposal is shown or the order became impossible. */
  readonly effect: readonly string[];
  /** The time left to answer, or the countdown of the crisis the proposal answers; empty for a hint. */
  readonly time: string;
  /** True for a proposal, false for a hint, which has nothing to accept. */
  readonly answerable: boolean;
}

/** Seconds of play the projected effect of a proposal is kept before it is projected again. */
const EFFECT_SECONDS = 2;
/** Seconds of play an order of the QG takes to reach the camp. */
export const QG_LATENCY = 3;
/** Longest answer of the model shown on the Minitel: a few lines of the tube. */
const ANSWER_CHARS = 160;
/** Words of a question about the link of the QG, answered here even during the tutorial. */
const LINK_WORDS = new Set(["CODE", "QG", "LIAISON", "APPAIRAGE"]);
/** Keys that answer a proposal anywhere, and the ones that do at the seat only. */
const ANSWER_KEYS: Readonly<Record<string, boolean>> = { KeyO: true, KeyN: false };
const SEAT_KEYS: Readonly<Record<string, boolean>> = {
  ...ANSWER_KEYS,
  Digit1: true,
  Numpad1: true,
  Digit2: false,
  Numpad2: false,
};

const THINKING = [WAITING];
const ANSWER_LINE = "O : OUI. N : NON.";
const REFUSED = ["ENTENDU, JE N'Y TOUCHE PAS."];
const EXPIRED = ["PAS DE REPONSE : J'ABANDONNE L'ORDRE."];
const QUEUE_FULL = "Stéphane a déjà trop d'ordres à valider : réessayez plus tard.";

/** True when a question asks for the link of the QG or its pairing code. */
export function isLinkQuestion(text: string): boolean {
  return minitelText(text)
    .split(/[^A-Z0-9]+/)
    .some((word) => LINK_WORDS.has(word));
}

/** The browser's network and timers. */
export const BROWSER_WIRES: Wires = {
  fetch: (url, init) => fetch(url, init),
  connect: browserSocket,
  delay: (milliseconds, run) => {
    setTimeout(run, milliseconds);
  },
};

/**
 * The remote side of MIRA, for the backend at `backend`. Without one, it claims nothing and opens nothing: MIRA keeps
 * to her scripted replies.
 */
export function createRemote(backend: string | undefined, wires: Wires, game: RemoteGame): Remote {
  let proposals = NO_PROPOSALS;
  let now = 0;
  let code: string | null = null;
  /** Counts the restarts of the mission, so that an answer to a question of an earlier mission is dropped. */
  let generation = 0;
  /** The last exchanges with the model, sent with the next question so that it can follow on. */
  let history: readonly Exchange[] = [];
  let effect: { readonly command: ToolCommand; readonly at: number; readonly lines: readonly string[] } | null = null;
  let voice = SILENT_VOICE;
  /** MIRA's suggestions as last given. */
  let current: readonly Suggestion[] = [];
  /** The projected cost by tonight of each option of the crises MIRA presented, by crisis. */
  let briefed: ReadonlyMap<number, readonly string[]> = new Map();
  /** The last crisis whose closing MIRA told. */
  let told = 0;

  const remember = (question: string, answer: string): void => {
    history = [...history, { question, answer }].slice(-HISTORY_EXCHANGES);
  };

  /** What the order shown would change by tonight, projected again every few seconds while it stays shown. */
  const effectOf = (command: ToolCommand): readonly string[] => {
    if (effect?.command !== command || now - effect.at >= EFFECT_SECONDS) {
      const mission = game.mission();
      const lines = orderRefusal(command, mission) ? [] : effectLines(compare(mission, command));
      effect = { command, at: now, lines };
    }
    return effect.lines;
  };

  const offer = (order: Order, source: ProposalSource, from: number, advice?: Advice): boolean => {
    const room = hasRoom(proposals);
    proposals = propose(proposals, advice ? { ...order, source, advice } : { ...order, source }, from);
    return room;
  };

  /** MIRA presents a crisis on the Minitel as it opens, the option she advises included. */
  const present = (crisisId: number, advised: number): void => {
    const mission = game.mission();
    const crisis = mission.crises.find(({ id }) => id === crisisId)!;
    const costs = optionCosts(mission, crisis);
    briefed = new Map([...briefed, [crisisId, costs]]);
    game.say(briefLines(mission, crisis, costs, advised));
  };

  /** MIRA tells how each crisis closed since the last frame, whoever closed it. */
  const tellOutcomes = (): void => {
    for (const decision of game.mission().decisions.filter(({ crisis }) => crisis > told)) {
      game.say(outcomeLines(decision, briefed.get(decision.crisis)?.[decision.option]));
      told = decision.crisis;
    }
  };

  /** MIRA brings up a new suggestion: on the Minitel, and on the panel as a proposal when it gives an order. */
  const bringUp = (suggestion: Suggestion): void => {
    const { id, priority, text, crisis, command } = suggestion;
    if (command?.type === "choose") {
      present(command.crisis, command.option);
    } else {
      game.say([shout(text), ...(suggestion.hint ? [shout(suggestion.hint)] : [])]);
    }
    if (command) {
      const advice = { id, priority, reason: text, crisis };
      offer({ command, label: orderLabel(command, game.mission()) }, "mira", now, advice);
    }
  };

  /** What the panel says of the time: the countdown of the crisis the proposal answers, or the seconds to answer. */
  const timeOf = (advice: Advice | undefined, seconds: number | null): string =>
    seconds === null ? countdownText(game.mission(), advice?.crisis) : `${seconds} s pour répondre`;

  const hintPanel = (): RemotePanel => {
    const suggestion = current.find(({ command }) => command === null);
    if (!suggestion) {
      return { ...proposalPanel(NO_PROPOSALS, now), effect: [], time: "", answerable: false };
    }
    const { priority, text } = suggestion;
    const fields = { source: ADVICE_NAMES[priority], order: text, reason: suggestion.hint, seconds: null };
    return { shown: true, ...fields, effect: [], time: "", answerable: false };
  };

  const linkLines = (): string[] => {
    if (code === null) {
      return ["LIAISON QG : HORS LIGNE."];
    }
    const refusal = linkRefusal(game.mission());
    return [`LIAISON QG : CODE ${code}`, "DONNE CE CODE AU QG.", ...(refusal ? [shout(refusal)] : [])];
  };

  /** A tool called by the QG: data at once, or an order proposed after the delay of the link. */
  const request = (tool: string, args: unknown): ToolResult => {
    const run = runHeadquartersTool(tool, args, game.mission());
    if (run.kind !== "order") {
      return run.kind === "data" ? { ok: true, data: run.data } : { ok: false, error: run.error };
    }
    if (!offer(run.order, "qg", now + QG_LATENCY)) {
      return { ok: false, error: QUEUE_FULL };
    }
    const message =
      `Ordre « ${run.order.label} » proposé à Stéphane : il arrive au camp dans ${QG_LATENCY} s, ` +
      "puis il le valide ou le refuse dans le jeu.";
    return { ok: true, data: { status: "pending", message } };
  };

  const link = backend
    ? createLink(linkUrl(backend), wires.connect, wires.delay, {
        // Told in the menu and when asked only: the code is the QG's business, not a step of the game.
        paired: (paired) => {
          code = paired;
        },
        request,
      })
    : null;
  const gateway = backend ? createGateway(backend, wires.fetch, wires.delay) : null;

  /**
   * MIRA concludes in a sentence of the model on the projection she asked for, once: the lines are already on the
   * tube, so the wait of this second call costs nothing. Without an answer, the lines stand alone.
   */
  const conclude = async (asking: Gateway, question: string, lines: readonly string[]): Promise<void> => {
    const asked = generation;
    const projection = lines.join(" ");
    const snapshot = missionSnapshot(game.mission());
    const answer = await asking.ask({ question, snapshot, history, projection });
    if (asked !== generation) {
      return;
    }
    const text = answer.kind === "answer" ? clip(shout(answer.text), ANSWER_CHARS) : "";
    if (text !== "") {
      game.say([text]);
    }
    remember(question, `${projection} ${text}`);
  };

  /** The model asked for a projection: MIRA computes it with the rules and writes it, without asking Stéphane. */
  const project = (asking: Gateway, args: Args, question: string): void => {
    const run = projectOrder(args, game.mission());
    if (run.kind === "error") {
      game.say([`PROJECTION IMPOSSIBLE : ${shout(run.error)}`]);
      return;
    }
    game.say(run.data.lines);
    void conclude(asking, question, run.data.lines);
  };

  /** What MIRA says of the reply of the gateway: the answer, a projection, the order she proposes, or her script. */
  const show = (asking: Gateway, answer: GatewayReply, question: string): void => {
    const mission = game.mission();
    if (answer.kind === "answer") {
      const text = clip(shout(answer.text), ANSWER_CHARS);
      game.say([text]);
      remember(question, text);
      return;
    }
    if (answer.kind === "tool" && answer.tool === PROJECT_TOOL) {
      project(asking, answer.args, question);
      return;
    }
    const run = answer.kind === "tool" ? runTool(answer.tool, answer.args, mission) : null;
    if (run?.kind === "order" && offer(run.order, "mira", now)) {
      game.say([`JE PROPOSE : ${shout(run.order.label)}.`, ANSWER_LINE]);
      remember(question, `Je propose : ${run.order.label}.`);
      return;
    }
    game.say(reply(question, { mission, topic: null }).lines);
  };

  const consult = async (asking: Gateway, question: string): Promise<void> => {
    const asked = generation;
    const answer = await asking.ask({ question, snapshot: missionSnapshot(game.mission()), history });
    if (asked === generation) {
      show(asking, answer, question);
    }
  };

  const answer = (accepted: boolean): boolean => {
    const answered = answerProposal(proposals);
    proposals = answered.state;
    const proposal = answered.answered;
    if (!proposal) {
      return false;
    }
    const refusal = accepted ? orderRefusal(proposal.command, game.mission()) : null;
    if (refusal) {
      game.say([`ORDRE IMPOSSIBLE : ${shout(refusal)}`]);
    } else if (accepted) {
      game.dispatch(proposal.command);
    } else if (proposal.source === "mira") {
      game.say(REFUSED);
    }
    return true;
  };

  return {
    claims: (text) => gateway !== null && (isLinkQuestion(text) || !game.tutorialRunning()),
    hear(text, claimed) {
      if (!claimed || gateway === null) {
        return;
      }
      if (isLinkQuestion(text)) {
        game.say(linkLines());
        return;
      }
      game.say(THINKING);
      void consult(gateway, text);
    },
    start: () => link?.start(),
    restart() {
      generation += 1;
      proposals = NO_PROPOSALS;
      history = [];
      effect = null;
      voice = SILENT_VOICE;
      current = [];
      briefed = new Map();
      told = 0;
    },
    run(time) {
      now = time;
      const step = runProposals(proposals, time);
      proposals = step.state;
      if (step.expired?.source === "mira") {
        game.say(EXPIRED);
      }
    },
    advise(suggestions) {
      tellOutcomes();
      const live = new Set(suggestions.map(({ id }) => id));
      proposals = withdraw(proposals, live);
      current = suggestions;
      const heard = listen(voice, suggestions, now);
      voice = heard.voice;
      for (const suggestion of heard.fresh) {
        bringUp(suggestion);
      }
    },
    answer,
    press(code, seated) {
      const keys = seated ? SEAT_KEYS : ANSWER_KEYS;
      return Object.hasOwn(keys, code) && answer(keys[code]);
    },
    panel() {
      const { shown } = proposals;
      if (!shown) {
        return hintPanel();
      }
      const panel = proposalPanel(proposals, now);
      return { ...panel, effect: effectOf(shown.command), time: timeOf(shown.advice, panel.seconds), answerable: true };
    },
    linkStatus() {
      if (link === null) {
        return null;
      }
      return code === null ? "Liaison QG : hors ligne" : `Liaison QG : code ${code}`;
    },
  };
}
