import type { Command } from "../game/commands";
import type { MissionState } from "../game/state";
import { clip, shout } from "../view/pages";
import { createGateway, type Delay, type Fetcher, type Gateway, type GatewayReply } from "./gateway";
import { browserSocket, type Connect, createLink, linkUrl, type ToolResult } from "./link";
import {
  answerProposal,
  hasRoom,
  NO_PROPOSALS,
  type ProposalPanel,
  type ProposalSource,
  proposalPanel,
  propose,
  runProposals,
} from "./proposals";
import { minitelText, reply } from "./reply";
import { missionSnapshot } from "./snapshot";
import { linkRefusal, type Order, orderRefusal, runHeadquartersTool, runTool } from "./tools";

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
  /** Stéphane accepts or refuses the proposal shown. False when none is. */
  answer(accepted: boolean): boolean;
  /** A key by its `KeyboardEvent.code`: 1 accepts the proposal shown, 2 refuses it. False when it did neither. */
  press(code: string): boolean;
  panel(): ProposalPanel;
  /** The state of the link for the pause menu, or `null` without a backend. */
  linkStatus(): string | null;
}

/** Seconds of play an order of the QG takes to reach the camp. */
export const QG_LATENCY = 3;
/** Longest answer of the model shown on the Minitel: a few lines of the tube. */
const ANSWER_CHARS = 160;
/** Words of a question about the link of the QG, answered here even during the tutorial. */
const LINK_WORDS = new Set(["CODE", "QG", "LIAISON", "APPAIRAGE"]);
const PROPOSAL_KEYS: Readonly<Record<string, boolean>> = { Digit1: true, Numpad1: true, Digit2: false, Numpad2: false };

const THINKING = ["..."];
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

  const offer = (order: Order, source: ProposalSource, from: number): boolean => {
    const room = hasRoom(proposals);
    proposals = propose(proposals, { ...order, source }, from);
    return room;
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
        paired: (paired) => {
          code = paired;
          if (paired) {
            game.say(linkLines());
          }
        },
        request,
      })
    : null;
  const gateway = backend ? createGateway(backend, wires.fetch, wires.delay) : null;

  /** What MIRA says of the reply of the gateway: the answer, the order she proposes, or her scripted reply. */
  const show = (answer: GatewayReply, question: string): void => {
    const mission = game.mission();
    if (answer.kind === "answer") {
      game.say([clip(shout(answer.text), ANSWER_CHARS)]);
      return;
    }
    const run = answer.kind === "tool" ? runTool(answer.tool, answer.args, mission) : null;
    if (run?.kind === "order" && offer(run.order, "mira", now)) {
      game.say([`JE PROPOSE : ${shout(run.order.label)}.`, "AU POSTE : 1 OUI, 2 NON."]);
      return;
    }
    game.say(reply(question, { mission, topic: null }).lines);
  };

  const consult = async (asking: Gateway, question: string): Promise<void> => {
    const asked = generation;
    const answer = await asking.ask(question, missionSnapshot(game.mission()));
    if (asked === generation) {
      show(answer, question);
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
    },
    run(time) {
      now = time;
      const step = runProposals(proposals, time);
      proposals = step.state;
      if (step.expired?.source === "mira") {
        game.say(EXPIRED);
      }
    },
    answer,
    press: (key) => Object.hasOwn(PROPOSAL_KEYS, key) && answer(PROPOSAL_KEYS[key]),
    panel: () => proposalPanel(proposals, now),
    linkStatus() {
      if (link === null) {
        return null;
      }
      return code === null ? "Liaison QG : hors ligne" : `Liaison QG : code ${code}`;
    },
  };
}
