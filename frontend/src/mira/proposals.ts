import type { Priority } from "./suggestions";
import type { Order } from "./tools";

/** Who proposes an order: MIRA through the gateway, or the QG through the satellite link. */
export type ProposalSource = "mira" | "qg";

/** What MIRA's own suggestion adds to an order she proposes unasked. */
export interface Advice {
  /** The situation it answers: the proposal goes once the situation is over. */
  readonly id: string;
  readonly priority: Priority;
  /** The crisis it answers: it stays shown as long as the crisis waits. */
  readonly crisis: number | null;
}

/** An order put to Stéphane, who accepts or refuses it. */
export interface Proposal extends Order {
  readonly source: ProposalSource;
  /** Set when MIRA proposes it unasked, from the rules of the game. */
  readonly advice?: Advice;
  /** Why it is proposed, in a sentence written with it: MIRA's own suggestions have one. */
  readonly reason?: string;
  /** The orders to pick one of by its number, when the question has several answers: the first is its own order. */
  readonly choices?: readonly Order[];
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
/** Seconds of play a question with several answers stays shown: long enough to read them and type a number. */
export const CHOICE_SECONDS = 60;

/** Seconds of play a proposal of its kind stays shown. */
export function secondsOf(proposal: Proposal): number {
  return proposal.choices ? CHOICE_SECONDS : PROPOSAL_SECONDS;
}
/** Most proposals at once, the one shown included. */
export const MOST_PROPOSALS = 4;

/** True while there is room for one more proposal. */
export function hasRoom(state: Proposals): boolean {
  return state.waiting.length + (state.shown ? 1 : 0) < MOST_PROPOSALS;
}

const isVital = (proposal: Proposal): boolean => proposal.advice?.priority === "vital";

/** How soon a proposal shows: the choice of a crisis first, then a vital one, then the others. */
function rankOf(proposal: Proposal): number {
  if ((proposal.advice?.crisis ?? null) !== null) {
    return 0;
  }
  return isVital(proposal) ? 1 : 2;
}

/** Queues a proposal to show from a time, in seconds of play. A full queue stays as it is, but for a vital one. */
export function propose(state: Proposals, proposal: Proposal, from: number): Proposals {
  return hasRoom(state) || isVital(proposal) ? { ...state, waiting: [...state.waiting, { ...proposal, from }] } : state;
}

/** Strips the timing off a proposal. */
function bare({ source, command, label, advice, reason, choices }: Proposal): Proposal {
  return {
    source,
    command,
    label,
    ...(advice ? { advice } : {}),
    ...(reason === undefined ? {} : { reason }),
    ...(choices ? { choices } : {}),
  };
}

/** Comes before another: the choice of a crisis, then a vital one, then the earliest. */
function isBefore(one: Waiting, other: Waiting): boolean {
  return rankOf(one) === rankOf(other) ? one.from < other.from : rankOf(one) < rankOf(other);
}

/** The first of the waiting proposals ready to show at a time: the one that comes before the others. */
function nextReady(waiting: readonly Waiting[], now: number): Waiting | null {
  return waiting
    .filter(({ from }) => from <= now)
    .reduce<Waiting | null>((first, next) => (first === null || isBefore(next, first) ? next : first), null);
}

/** Until when a proposal shows: as long as its crisis waits, or the seconds of its kind. */
function shownUntil(proposal: Proposal, now: number): number {
  return (proposal.advice?.crisis ?? null) === null ? now + secondsOf(proposal) : Infinity;
}

/** The proposal shown goes back to wait for its turn, from a time: it shows again later, for its whole time. */
export function suspend(state: Proposals, now: number): Proposals {
  return state.shown ? { shown: null, waiting: [{ ...bare(state.shown), from: now }, ...state.waiting] } : state;
}

/** A proposal ready that comes before the one shown takes its place: a vital one, or the choice of a crisis. */
function makeWay(state: Proposals, now: number): Proposals {
  const { shown } = state;
  const sooner = shown !== null && state.waiting.some((item) => item.from <= now && rankOf(item) < rankOf(shown));
  return sooner ? suspend(state, now) : state;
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
