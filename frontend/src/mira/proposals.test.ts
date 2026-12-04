import { describe, expect, it } from "vitest";
import {
  type Advice,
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
  withdraw,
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

function advised(proposal: Proposal, advice: Partial<Advice> = {}): Proposal {
  return {
    ...proposal,
    advice: { id: proposal.label, priority: "urgent", reason: "Parce que.", crisis: null, ...advice },
  };
}

const CHOOSE: Proposal = advised(
  { source: "mira", command: { type: "choose", crisis: 3, option: 0 }, label: "Crise n° 3 : tout mettre à l'abri" },
  { id: "crisis-3", priority: "vital", crisis: 3 },
);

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
    expect(proposalPanel(NO_PROPOSALS, 0)).toEqual({ shown: false, source: "", order: "", reason: "", seconds: 0 });
    const shown = at(propose(NO_PROPOSALS, SLEEP, 0), 0);
    expect(proposalPanel(shown, 0.5)).toEqual({
      shown: true,
      source: "Le QG propose",
      order: "Mettre le labo en veille",
      reason: "",
      seconds: 20,
    });
    expect(proposalPanel(at(propose(NO_PROPOSALS, RECALL, 0), 0), 19.2).source).toBe("MIRA propose");
  });

  it("heads MIRA's own advice by how pressing it is, with why, and no seconds while it waits on a crisis", () => {
    expect(proposalPanel(at(propose(NO_PROPOSALS, advised(SLEEP), 0), 0), 0)).toMatchObject({
      source: "MIRA · urgent",
      reason: "Parce que.",
      seconds: 20,
    });
    expect(proposalPanel(at(propose(NO_PROPOSALS, advised(SLEEP, { priority: "useful" }), 0), 0), 0).source).toBe(
      "MIRA conseille",
    );
    expect(proposalPanel(at(propose(NO_PROPOSALS, CHOOSE, 0), 0), 500)).toMatchObject({
      source: "MIRA · vital",
      seconds: null,
    });
  });
});

describe("MIRA's advice among the proposals", () => {
  it("stays shown as long as its crisis waits, and keeps its advice once answered", () => {
    const shown = at(propose(NO_PROPOSALS, CHOOSE, 0), 0);
    expect(shown.shown).toEqual({ ...CHOOSE, until: Infinity });
    expect(runProposals(shown, 1000).expired).toBeNull();
    expect(answerProposal(shown).answered).toEqual(CHOOSE);
  });

  it("puts a vital one first, ahead of the queue and of the one shown, which waits again", () => {
    const queued = at(propose(propose(NO_PROPOSALS, SLEEP, 0), RECALL, 0), 0);
    expect(queued.shown?.label).toBe(SLEEP.label);
    const urgent = at(propose(queued, CHOOSE, 2), 2);
    expect(urgent.shown).toEqual({ ...CHOOSE, until: Infinity });
    expect(urgent.waiting.map(({ label, from }) => [label, from])).toEqual([
      [SLEEP.label, 2],
      [RECALL.label, 0],
    ]);
    const answered = at(answerProposal(urgent).state, 3);
    expect(answered.shown?.label).toBe(RECALL.label);
    expect(at(propose(urgent, { ...CHOOSE, label: "autre" }, 3), 3).shown?.label).toBe(CHOOSE.label);
  });

  it("finds room for a vital one in a full queue", () => {
    let state = NO_PROPOSALS;
    for (let count = 0; count < MOST_PROPOSALS; count++) {
      state = propose(state, RECALL, count);
    }
    expect(propose(state, CHOOSE, 9).waiting).toHaveLength(MOST_PROPOSALS + 1);
  });

  it("goes once its situation is over, shown or waiting, while the other proposals stay", () => {
    const state = at(propose(propose(propose(NO_PROPOSALS, advised(SLEEP), 0), advised(RECALL), 0), SLEEP, 0), 0);
    expect(withdraw(state, new Set([SLEEP.label, RECALL.label]))).toBe(state);
    const kept = withdraw(state, new Set([RECALL.label]));
    expect(kept.shown).toBeNull();
    expect(kept.waiting.map(({ label }) => label)).toEqual([RECALL.label, SLEEP.label]);
    expect(withdraw(state, new Set([SLEEP.label])).waiting.map(({ label }) => label)).toEqual([SLEEP.label]);
  });
});
