import { describe, expect, it } from "vitest";
import {
  answerProposal,
  hasRoom,
  MOST_PROPOSALS,
  NO_PROPOSALS,
  type Proposal,
  PROPOSAL_SECONDS,
  type Proposals,
  proposalPanel,
  propose,
  runProposals,
} from "./proposals";

const RECALL: Proposal = {
  source: "mira",
  command: { type: "deploy", machine: "drone1", deployed: false },
  label: "Rappeler le drone 1",
};
const SLEEP: Proposal = {
  source: "qg",
  command: { type: "standby", device: "lab", standby: true },
  label: "Mettre le labo en veille",
};

const at = (state: Proposals, now: number) => runProposals(state, now).state;

describe("proposals", () => {
  it("show a proposal from its time, then let it expire as refused", () => {
    const queued = propose(NO_PROPOSALS, SLEEP, 13);
    expect(at(queued, 12).shown).toBeNull();
    const shown = at(queued, 13);
    expect(shown).toEqual({ shown: { ...SLEEP, until: 13 + PROPOSAL_SECONDS }, waiting: [] });
    expect(runProposals(shown, 32)).toEqual({ state: shown, expired: null });
    expect(runProposals(shown, 33)).toEqual({ state: NO_PROPOSALS, expired: SLEEP });
  });

  it("show one at a time, the earliest ready first, and the next as soon as one is gone", () => {
    let state = propose(propose(NO_PROPOSALS, SLEEP, 13), RECALL, 10);
    state = at(state, 14);
    expect(state.shown?.label).toBe(RECALL.label);
    expect(at(propose(propose(NO_PROPOSALS, SLEEP, 13), RECALL, 20), 25).shown?.label).toBe(SLEEP.label);
    const answered = answerProposal(state);
    expect(answered.answered).toEqual(RECALL);
    expect(at(answered.state, 15).shown).toEqual({ ...SLEEP, until: 15 + PROPOSAL_SECONDS });
    const expiring = runProposals(state, 34);
    expect(expiring.expired).toEqual(RECALL);
    expect(expiring.state.shown).toEqual({ ...SLEEP, until: 34 + PROPOSAL_SECONDS });
  });

  it("keep a short queue, and refuse more", () => {
    let state = NO_PROPOSALS;
    for (let count = 0; count < MOST_PROPOSALS; count++) {
      expect(hasRoom(state)).toBe(true);
      state = at(propose(state, RECALL, count), count);
    }
    expect(state.shown).not.toBeNull();
    expect(hasRoom(state)).toBe(false);
    expect(propose(state, SLEEP, 9)).toBe(state);
  });

  it("answer nothing when no proposal is shown", () => {
    expect(answerProposal(propose(NO_PROPOSALS, RECALL, 5))).toEqual({
      state: propose(NO_PROPOSALS, RECALL, 5),
      answered: null,
    });
  });
});

describe("proposalPanel", () => {
  it("names who proposes, the order and the whole seconds left", () => {
    expect(proposalPanel(NO_PROPOSALS, 0)).toEqual({ shown: false, source: "", order: "", seconds: 0 });
    const shown = at(propose(NO_PROPOSALS, SLEEP, 0), 0);
    expect(proposalPanel(shown, 0.5)).toEqual({
      shown: true,
      source: "Le QG propose",
      order: "Mettre le labo en veille",
      seconds: 20,
    });
    expect(proposalPanel(at(propose(NO_PROPOSALS, RECALL, 0), 0), 19.2).source).toBe("MIRA propose");
  });
});
