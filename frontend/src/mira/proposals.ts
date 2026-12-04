import type { Priority } from "./suggestions";
import type { Order } from "./tools";

/** Who proposes an order: MIRA through the gateway, or the QG through the satellite link. */
export type ProposalSource = "mira" | "qg";

/** What MIRA's own suggestion adds to an order she proposes unasked. */
export interface Advice {
  /** The situation it answers: the proposal goes once the situation is over. */
  readonly id: string;
  readonly priority: Priority;
  /** Why, in a sentence or two. */
  readonly reason: string;
  /** The crisis it answers: it stays shown as long as the crisis waits. */
  readonly crisis: number | null;
}

/** An order put to Stéphane, who accepts or refuses it. */
export interface Proposal extends Order {
  readonly source: ProposalSource;
  /** Set when MIRA proposes it unasked, from the rules of the game. */
  readonly advice?: Advice;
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

const isVital = (proposal: Proposal): boolean => proposal.advice?.priority === "vital";

/** Queues a proposal to show from a time, in seconds of play. A full queue stays as it is, but for a vital one. */
export function propose(state: Proposals, proposal: Proposal, from: number): Proposals {
  return hasRoom(state) || isVital(proposal) ? { ...state, waiting: [...state.waiting, { ...proposal, from }] } : state;
}

/** Strips the timing off a proposal. */
function bare({ source, command, label, advice }: Proposal): Proposal {
  return advice ? { source, command, label, advice } : { source, command, label };
}

/** Comes before another: vital first, then the earliest. */
function isBefore(one: Waiting, other: Waiting): boolean {
  return isVital(one) === isVital(other) ? one.from < other.from : isVital(one);
}

/** The first of the waiting proposals ready to show at a time: a vital one, then the earliest. */
function nextReady(waiting: readonly Waiting[], now: number): Waiting | null {
  return waiting
    .filter(({ from }) => from <= now)
    .reduce<Waiting | null>((first, next) => (first === null || isBefore(next, first) ? next : first), null);
}

/** Until when a proposal shows: as long as its crisis waits, or PROPOSAL_SECONDS. */
function shownUntil(proposal: Proposal, now: number): number {
  return (proposal.advice?.crisis ?? null) === null ? now + PROPOSAL_SECONDS : Infinity;
}

/** A vital proposal ready takes the place of one that is not, which waits again for its turn. */
function makeWay(state: Proposals, now: number): Proposals {
  const { shown } = state;
  const vital = state.waiting.some((item) => item.from <= now && isVital(item));
  if (!shown || isVital(shown) || !vital) {
    return state;
  }
  return { shown: null, waiting: [{ ...bare(shown), from: now }, ...state.waiting] };
}

/**
 * The proposals at a time, in seconds of play: the one shown expires once its time is up, and the next one ready
 * takes its place, a vital one before the others. Gives the one that expired, which counts as refused.
 */
export function runProposals(state: Proposals, now: number): { state: Proposals; expired: Proposal | null } {
  const expired = state.shown && now >= state.shown.until ? bare(state.shown) : null;
  const current = makeWay({ ...state, shown: expired ? null : state.shown }, now);
  const next = current.shown ? null : nextReady(current.waiting, now);
  if (!next) {
    return { state: current, expired };
  }
  const shown = { ...bare(next), until: shownUntil(next, now) };
  return { state: { shown, waiting: current.waiting.filter((item) => item !== next) }, expired };
}

/** Takes away MIRA's proposals whose situation is over: their id is no longer among the live ones. */
export function withdraw(state: Proposals, live: ReadonlySet<string>): Proposals {
  const stale = (proposal: Proposal): boolean => proposal.advice !== undefined && !live.has(proposal.advice.id);
  const shown = state.shown && stale(state.shown) ? null : state.shown;
  const waiting = state.waiting.filter((item) => !stale(item));
  return shown === state.shown && waiting.length === state.waiting.length ? state : { shown, waiting };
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
  /** Why MIRA proposes it unasked, empty otherwise. */
  readonly reason: string;
  /** Whole seconds left to answer, or `null` while it waits on a crisis. */
  readonly seconds: number | null;
}

const SOURCE_NAMES: Readonly<Record<ProposalSource, string>> = { mira: "MIRA propose", qg: "Le QG propose" };
/** How MIRA heads what she proposes unasked, by how pressing it is. */
export const ADVICE_NAMES: Readonly<Record<Priority, string>> = {
  vital: "MIRA · vital",
  urgent: "MIRA · urgent",
  useful: "MIRA conseille",
};

/** The panel at a time, in seconds of play. */
export function proposalPanel(state: Proposals, now: number): ProposalPanel {
  const { shown } = state;
  if (!shown) {
    return { shown: false, source: "", order: "", reason: "", seconds: 0 };
  }
  const { advice } = shown;
  return {
    shown: true,
    source: advice ? ADVICE_NAMES[advice.priority] : SOURCE_NAMES[shown.source],
    order: shown.label,
    reason: advice?.reason ?? "",
    seconds: Number.isFinite(shown.until) ? Math.ceil(shown.until - now) : null,
  };
}
