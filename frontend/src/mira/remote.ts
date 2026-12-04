import type { Command } from "../game/commands";
import type { MissionState } from "../game/state";
import type { Tone } from "../scene/screens";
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
  type Advice,
  answerProposal,
  hasRoom,
  NO_PROPOSALS,
  type Proposal,
  secondsOf,
  type ProposalSource,
  propose,
  runProposals,
  suspend,
  withdraw,
} from "./proposals";
import { briefLines, outcomeLines, ROW_CHARS } from "./crisisBrief";
import { optionCosts } from "./projectionText";
import { minitelText, reply } from "./reply";
import { missionSnapshot } from "./snapshot";
import type { Suggestion } from "./suggestions";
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
} from "./tools";
import { listen, SILENT_VOICE } from "./voice";

/** What the remote side needs of the game. */
export interface RemoteGame {
  mission(): MissionState;
  /** Carries out an order as if given from the cockpit. */
  dispatch(command: Command): void;
  /** MIRA writes sentences on the Minitel, uppercase without accents, in a tone or the page ink. */
  say(lines: readonly string[], tone?: Tone): void;
  /** An alert takes the whole Minitel: it is wiped, ALERTE blinks, then MIRA writes the sentences about it. */
  alert(lines: readonly string[]): void;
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
  /**
   * True when it takes on itself the answer to a message: the answer to the question it asked, or a question MIRA has
   * no scripted answer for. A `scripted` message, which MIRA answers by her script, is only taken as an answer.
   */
  claims(text: string, scripted?: boolean): boolean;
  /** A message sent to MIRA, with whether it was claimed: a claimed one is answered here, later. */
  hear(text: string, claimed: boolean): void;
  /** Opens the link of the QG, once. */
  start(): void;
  /** Forgets the proposals and the answers on their way: the mission starts over. */
  restart(): void;
  /** Lets the proposals arrive and expire, at a time in seconds of play. */
  run(now: number): void;
  /**
   * MIRA's suggestions as they stand, at the time of the last `run`: she writes the new ones on the Minitel, an order
   * as a proposal each, and takes back the ones that are over. While a proposal waits for its answer, she writes
   * nothing else: the orders queue up, the rest waits for the answer.
   */
  advise(suggestions: readonly Suggestion[]): void;
  /**
   * A key by its `KeyboardEvent.code`: O accepts the proposal shown and N refuses it wherever they come, as no screen
   * but the Minitel uses them; 1 and 2 as well when `seated`, as a screen in full view may use the digits. False when
   * it did neither.
   */
  press(code: string, seated: boolean): boolean;
  /** True while a proposal waits for Stéphane's answer, the choice of a crisis included. */
  proposing(): boolean;
  /** The state of the link for the pause menu, or `null` without a backend. */
  linkStatus(): string | null;
}

/** Seconds of play an order of the QG takes to reach the camp. */
export const QG_LATENCY = 3;
/** Longest answer of the model shown on the Minitel: a few lines of the tube. */
const ANSWER_CHARS = 160;
/** Words of a question about the link of the QG, answered here even during the tutorial. */
const LINK_WORDS = new Set(["CODE", "QG", "LIAISON", "APPAIRAGE"]);
/** An answer to the proposal shown: the rank of the order taken, 0 for the only one, or `null` for a refusal. */
type Pick = number | null;
/** Keys that answer a proposal anywhere, and the ones that do at the seat only. */
const ANSWER_KEYS: Readonly<Record<string, Pick>> = { KeyO: 0, KeyN: null };
const SEAT_KEYS: Readonly<Record<string, Pick>> = { ...ANSWER_KEYS, Digit1: 0, Numpad1: 0, Digit2: null, Numpad2: null };
/** The digit keys, which pick an order by its number at the seat when the proposal has several. */
const DIGIT_KEY = /^(?:Digit|Numpad)([1-9])$/;

/** Words typed on the Minitel that answer the proposal shown, as its keys do elsewhere. */
const ANSWER_WORDS: Readonly<Record<string, Pick>> = { O: 0, OUI: 0, N: null, NON: null };

const THINKING = [WAITING];
/** The keys that answer a proposal, with the seconds left to answer it. */
const answerLine = (seconds: number): string => `O : OUI. N : NON. (${Math.ceil(seconds)} S)`;
/** The orders of a proposal that has several, each on a row under its number, then the keys that answer. */
function choiceLines(choices: readonly Order[], seconds: number): string[] {
  const digits = choices.map((_, rank) => `${rank + 1}`);
  const keys = `${digits.slice(0, -1).join(", ")} OU ${digits.at(-1)}`;
  return [
    ...choices.map(({ label }, rank) => clip(`${rank + 1} : ${shout(label)}`, ROW_CHARS)),
    `TAPE ${keys}. N : NON. (${Math.ceil(seconds)} S)`,
  ];
}
const PROPOSERS: Readonly<Record<ProposalSource, string>> = { mira: "JE PROPOSE", qg: "LE QG PROPOSE" };
const REFUSED = ["ENTENDU, JE N'Y TOUCHE PAS."];
const EXPIRED = ["PAS DE REPONSE : J'ABANDONNE L'ORDRE."];
/** Seconds of play a number still answers a question with several answers once its time is up. */
const LATE_SECONDS = 60;
/** What MIRA says when a question with several answers runs out: a number still answers it for a while. */
const expiredChoice = (count: number): string[] => [
  `PAS DE REPONSE. TAPE ENCORE UN CHIFFRE DE 1 A ${count} SI TU VEUX.`,
];
const QUEUE_FULL = "Stéphane a déjà trop d'ordres à valider : réessayez plus tard.";

/** True when MIRA may bring up a suggestion: only a crisis while one is open, only an order while a proposal waits. */
function mayBringUp(suggestion: Suggestion, urgent: boolean, asking: boolean): boolean {
  if (urgent) {
    return suggestion.crisis !== null;
  }
  return !asking || suggestion.command !== null;
}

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
  let voice = SILENT_VOICE;
  /** The projected cost by tonight of each option of the crises MIRA presented, by crisis. */
  let briefed: ReadonlyMap<number, readonly string[]> = new Map();
  /** The last crisis whose closing MIRA told. */
  let told = 0;
  /** The question with several answers that ran out, which a number still answers until a time, with no crisis open. */
  let late: { readonly proposal: Proposal; readonly until: number } | null = null;

  /** The question a number or a key answers: the proposal shown, or the one that just ran out. */
  const asked = (): Proposal | null => {
    if (proposals.shown) {
      return proposals.shown;
    }
    const open = late !== null && now < late.until && game.mission().crises.length === 0;
    return open ? late!.proposal : null;
  };

  const remember = (question: string, answer: string): void => {
    history = [...history, { question, answer }].slice(-HISTORY_EXCHANGES);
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
    // An alert stands alone on the tube: the question shown waits for after it, as it is wiped with the rest.
    proposals = suspend(proposals, now);
    game.alert(briefLines(crisis, costs, advised));
  };

  /** MIRA tells how each crisis closed since the last frame, whoever closed it. */
  const tellOutcomes = (): void => {
    for (const decision of game.mission().decisions.filter(({ crisis }) => crisis > told)) {
      game.say(outcomeLines(decision, briefed.get(decision.crisis)?.[decision.option]));
      told = decision.crisis;
    }
  };

  /**
   * A proposal comes up: MIRA writes it whole on the Minitel, in the ink of the questions, so that what O and N answer
   * is the last thing on the tube: why, the order, and the keys that answer it with the seconds to do it. The choice
   * of a crisis is already in her alert.
   */
  const announce = ({ source, command, label, reason, choices }: Proposal): void => {
    if (command.type === "choose") {
      return;
    }
    const why = reason === undefined ? [] : [reason];
    const asked = choices
      ? choiceLines(choices, secondsOf({ source, command, label, choices }))
      : [`${PROPOSERS[source]} : ${shout(label)}.`, answerLine(secondsOf({ source, command, label }))];
    game.say([...why, ...asked], "question");
  };

  /**
   * After an answer to something Stéphane typed, MIRA asks again the question still waiting, so that it stays the
   * last thing on the tube.
   */
  const remind = (): void => {
    const shown = proposals.shown;
    if (!shown || shown.command.type === "choose") {
      return;
    }
    const left = shown.until - now;
    const asked = shown.choices
      ? ["J'ATTENDS TON CHOIX :", ...choiceLines(shown.choices, left)]
      : [`J'ATTENDS TA REPONSE : ${shout(shown.label)} ?`, answerLine(left)];
    game.say(asked, "question");
  };

  /**
   * MIRA brings up a new suggestion: a crisis as an alert, an order as a proposal written once its turn comes, with
   * the suggestion as its reason, the rest on the Minitel at once.
   */
  const bringUp = (suggestion: Suggestion): void => {
    const { id, priority, text, crisis, command } = suggestion;
    if (command?.type === "choose") {
      present(command.crisis, command.option);
    } else if (!command) {
      game.say([shout(text), ...(suggestion.hint ? [shout(suggestion.hint)] : [])]);
    }
    if (command) {
      const several = (suggestion.choices?.length ?? 0) > 1 ? { choices: suggestion.choices } : {};
      const order = { command, label: orderLabel(command, game.mission()), reason: shout(text), ...several };
      offer(order, "mira", now, { id, priority, crisis });
    }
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
    remind();
  };

  /** The model asked for a projection: MIRA computes it with the rules and writes it, without asking Stéphane. */
  const project = (asking: Gateway, args: Args, question: string): void => {
    const run = projectOrder(args, game.mission());
    if (run.kind === "error") {
      game.say([`PROJECTION IMPOSSIBLE : ${shout(run.error)}`]);
      remind();
      return;
    }
    game.say(run.data.lines);
    void conclude(asking, question, run.data.lines);
  };

  /**
   * What MIRA says of the reply of the gateway: the answer, a projection, the order she proposes, or her script; then
   * the question still waiting, if any.
   */
  const show = (asking: Gateway, answer: GatewayReply, question: string): void => {
    if (answer.kind === "tool" && answer.tool === PROJECT_TOOL) {
      // The question waiting is asked again once she concludes.
      project(asking, answer.args, question);
      return;
    }
    tell(answer, question);
    remind();
  };

  /** The answer of the gateway, the order it proposes, or MIRA's script. */
  const tell = (answer: GatewayReply, question: string): void => {
    const mission = game.mission();
    if (answer.kind === "answer") {
      const text = clip(shout(answer.text), ANSWER_CHARS);
      game.say([text]);
      remember(question, text);
      return;
    }
    const run = answer.kind === "tool" ? runTool(answer.tool, answer.args, mission) : null;
    if (run?.kind === "order" && offer(run.order, "mira", now)) {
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

  /** The order a number picks among the ones of the proposal shown, or undefined when it has no such number. */
  const numbered = (digit: string): Pick | undefined => {
    const rank = Number(digit) - 1;
    return asked()?.choices?.[rank] ? rank : undefined;
  };

  /** The answer a message gives to the proposal shown, or undefined when it is none or nothing is proposed. */
  const typedAnswer = (text: string): Pick | undefined => {
    const word = minitelText(text).trim();
    if (asked() === null) {
      return undefined;
    }
    return Object.hasOwn(ANSWER_WORDS, word) ? ANSWER_WORDS[word] : numbered(word);
  };

  /** The answer a key gives to the proposal shown: a number picks among several orders, at the seat only. */
  const keyAnswer = (code: string, seated: boolean): Pick | undefined => {
    const digit = seated && asked()?.choices ? DIGIT_KEY.exec(code)?.[1] : undefined;
    if (digit !== undefined) {
      return numbered(digit);
    }
    const keys = seated ? SEAT_KEYS : ANSWER_KEYS;
    return Object.hasOwn(keys, code) ? keys[code] : undefined;
  };

  const answer = (pick: Pick): boolean => {
    const answered = answerProposal(proposals);
    proposals = answered.state;
    const proposal = answered.answered ?? asked();
    late = null;
    if (!proposal) {
      return false;
    }
    if (pick === null) {
      game.say(REFUSED);
      return true;
    }
    const command = proposal.choices?.[pick]?.command ?? proposal.command;
    const refusal = orderRefusal(command, game.mission());
    if (refusal) {
      game.say([`ORDRE IMPOSSIBLE : ${shout(refusal)}`]);
      return true;
    }
    const label = orderLabel(command, game.mission());
    game.dispatch(command);
    // The choice of a crisis is told as it closes, with its cost: no need to say it twice.
    if (command.type !== "choose") {
      game.say([`C'EST FAIT : ${shout(label)}.`]);
    }
    return true;
  };

  return {
    claims: (text, scripted = false) =>
      typedAnswer(text) !== undefined ||
      (!scripted && gateway !== null && (isLinkQuestion(text) || !game.tutorialRunning())),
    hear(text, claimed) {
      const typed = claimed ? typedAnswer(text) : undefined;
      if (typed !== undefined) {
        answer(typed);
        return;
      }
      if (!claimed || gateway === null) {
        // Answered by her script, already on the tube.
        remind();
        return;
      }
      if (isLinkQuestion(text)) {
        game.say(linkLines());
        remind();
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
      voice = SILENT_VOICE;
      briefed = new Map();
      told = 0;
      late = null;
    },
    run(time) {
      now = time;
      const before = proposals.shown;
      const step = runProposals(proposals, time);
      proposals = step.state;
      const { expired } = step;
      if (expired?.choices) {
        late = { proposal: expired, until: time + LATE_SECONDS };
        game.say(expiredChoice(expired.choices.length), "question");
      } else if (expired?.source === "mira") {
        game.say(EXPIRED);
      }
      if (proposals.shown && proposals.shown !== before) {
        late = null;
        announce(proposals.shown);
      }
    },
    advise(suggestions) {
      tellOutcomes();
      const live = new Set(suggestions.map(({ id }) => id));
      proposals = withdraw(proposals, live);
      // While a crisis is open she speaks of nothing else: the rest waits for it to close, and comes up then. While a
      // proposal waits for its answer, the orders queue up behind it, and the rest waits for the answer.
      const urgent = game.mission().crises.length > 0;
      const asking = proposals.shown !== null;
      const heard = listen(voice, suggestions.filter((item) => mayBringUp(item, urgent, asking)), now);
      voice = heard.voice;
      for (const suggestion of heard.fresh) {
        bringUp(suggestion);
      }
    },
    press(code, seated) {
      const pick = keyAnswer(code, seated);
      return pick !== undefined && answer(pick);
    },
    proposing: () => proposals.shown !== null,
    linkStatus() {
      if (link === null) {
        return null;
      }
      return code === null ? "Liaison QG : hors ligne" : `Liaison QG : code ${code}`;
    },
  };
}
