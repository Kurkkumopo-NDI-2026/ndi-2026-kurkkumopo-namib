import type { Order } from "./tools";

/** Who proposes an order: MIRA through the gateway, or the QG through the satellite link. */
export type ProposalSource = "mira" | "qg";

/** An order put to Stéphane, who accepts or refuses it. */
export interface Proposal extends Order {
  readonly source: ProposalSource;
}

interface Waiting extends Proposal {
  /** Seconds of play it shows from: the QG is heard after a delay. */
  readonly from: number;
}

interface Shown extends Proposal {
  /** Seconds of play it counts as refused at. */
  readonly until: number;
}

/** The proposal shown, if any, and the ones waiting their turn. */
export interface Proposals {
  readonly shown: Shown | null;
  readonly waiting: readonly Waiting[];
}

export const NO_PROPOSALS: Proposals = { shown: null, waiting: [] };

/** Seconds of play a proposal stays shown before it counts as refused. */
export const PROPOSAL_SECONDS = 20;
/** Most proposals at once, the one shown included. */
export const MOST_PROPOSALS = 4;

/** True while there is room for one more proposal. */
export function hasRoom(state: Proposals): boolean {
  return state.waiting.length + (state.shown ? 1 : 0) < MOST_PROPOSALS;
}

/** Queues a proposal to show from a time, in seconds of play. A full queue stays as it is. */
export function propose(state: Proposals, proposal: Proposal, from: number): Proposals {
  return hasRoom(state) ? { ...state, waiting: [...state.waiting, { ...proposal, from }] } : state;
}

/** Strips the timing off a proposal. */
function bare({ source, command, label }: Proposal): Proposal {
  return { source, command, label };
}

/** The first of the waiting proposals ready to show at a time, the earliest first. */
function nextReady(waiting: readonly Waiting[], now: number): Waiting | null {
  const ready = waiting.filter(({ from }) => from <= now);
  return ready.length === 0 ? null : ready.reduce((first, next) => (next.from < first.from ? next : first));
}

/**
 * The proposals at a time, in seconds of play: the one shown expires once its time is up, and the next one ready
 * takes its place. Gives the one that expired, which counts as refused.
 */
export function runProposals(state: Proposals, now: number): { state: Proposals; expired: Proposal | null } {
  const expired = state.shown && now >= state.shown.until ? bare(state.shown) : null;
  const current = expired ? null : state.shown;
  const next = current ? null : nextReady(state.waiting, now);
  if (!next) {
    return { state: { ...state, shown: current }, expired };
  }
  const shown = { ...bare(next), until: now + PROPOSAL_SECONDS };
  return { state: { shown, waiting: state.waiting.filter((item) => item !== next) }, expired };
}

/** Stéphane answers the proposal shown: gives it with the proposals left, or `null` when none is shown. */
export function answerProposal(state: Proposals): { state: Proposals; answered: Proposal | null } {
  return { state: { ...state, shown: null }, answered: state.shown && bare(state.shown) };
}

/** What the panel of the visor shows. */
export interface ProposalPanel {
  readonly shown: boolean;
  readonly source: string;
  readonly order: string;
  /** Whole seconds left to answer. */
  readonly seconds: number;
}

const SOURCE_NAMES: Readonly<Record<ProposalSource, string>> = { mira: "MIRA propose", qg: "Le QG propose" };

/** The panel at a time, in seconds of play. */
export function proposalPanel(state: Proposals, now: number): ProposalPanel {
  const { shown } = state;
  if (!shown) {
    return { shown: false, source: "", order: "", seconds: 0 };
  }
  return { shown: true, source: SOURCE_NAMES[shown.source], order: shown.label, seconds: Math.ceil(shown.until - now) };
}
