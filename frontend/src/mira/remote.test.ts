import { afterEach, describe, expect, it, vi } from "vitest";
import { applyCommand, type Command } from "../game/commands";
import { decide, openCrisis, runCountdown } from "../game/decisions";
import { compare } from "../game/projection";
import { type MissionState, startMission } from "../game/state";
import type { Fetcher } from "./gateway";
import type { Connect, SocketHandlers } from "./link";
import { effectLines } from "./projectionText";
import { PROPOSAL_SECONDS } from "./proposals";
import { BROWSER_WIRES, createRemote, isLinkQuestion, QG_LATENCY, type RemoteGame } from "./remote";
import { missionSnapshot } from "./snapshot";
import type { Suggestion } from "./suggestions";

const UNKNOWN = ["JE N'AI PAS COMPRIS.", "ESSAIE : METEO, ETAT, ALERTES, ROBOTS."];

/** Lets the promises of the fake network settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A game whose mission follows the orders dispatched, and which keeps what MIRA said. */
function fakeGame() {
  const said: string[][] = [];
  const dispatched: Command[] = [];
  const game = { state: startMission(2019), tutorial: false, said, dispatched };
  const remote: RemoteGame = {
    mission: () => game.state,
    dispatch: (command) => {
      dispatched.push(command);
      game.state = applyCommand(game.state, command);
    },
    say: (lines) => said.push([...lines]),
    tutorialRunning: () => game.tutorial,
  };
  return Object.assign(game, { remote });
}

/** A backend whose gateway answers each question with the next reply, and whose link is opened on demand. */
function fakeWires(...replies: unknown[]) {
  const bodies: unknown[] = [];
  const sockets: { url: string; handlers: SocketHandlers; sent: unknown[] }[] = [];
  const timers: (() => void)[] = [];
  const fetch: Fetcher = async (url, init) => {
    if (url.endsWith("/session")) {
      return { status: 200, json: async () => ({ token: "t" }) };
    }
    bodies.push(JSON.parse(init.body ?? ""));
    const next = replies.shift();
    return { status: 200, json: async () => next };
  };
  const connect: Connect = (url, handlers) => {
    const sent: unknown[] = [];
    sockets.push({ url, handlers, sent });
    return { send: (text) => sent.push(JSON.parse(text)) };
  };
  const wires = { fetch, connect, delay: (_milliseconds: number, run: () => void) => timers.push(run) };
  /** Opens the link and pairs it under a code; gives the requests the QG sends over it. */
  const pair = (code = "K7QX2M") => {
    sockets.at(-1)?.handlers.message(JSON.stringify({ type: "paired", code }));
    let id = 0;
    return (tool: string, args: unknown = {}) => {
      id += 1;
      const socket = sockets.at(-1)!;
      socket.handlers.message(JSON.stringify({ type: "request", id: String(id), tool, args }));
      return socket.sent.at(-1) as { ok: boolean; data?: { status: string; message: string }; error?: string };
    };
  };
  return { wires, bodies, sockets, timers, pair };
}

function online(...replies: unknown[]) {
  const game = fakeGame();
  const network = fakeWires(...replies);
  const remote = createRemote("http://backend:8080", network.wires, game.remote);
  return { game, remote, ...network };
}

const sleeping = (state: MissionState): MissionState => ({
  ...state,
  devices: { ...state.devices, antenna: { ...state.devices.antenna, standby: true } },
});

describe("isLinkQuestion", () => {
  it("knows the words of the link of the QG", () => {
    expect(isLinkQuestion("le code ?")).toBe(true);
    expect(isLinkQuestion("Liaison")).toBe(true);
    expect(isLinkQuestion("que faire")).toBe(false);
  });
});

describe("createRemote without a backend", () => {
  it("claims nothing, opens nothing and shows no link", () => {
    const game = fakeGame();
    const network = fakeWires();
    const remote = createRemote(undefined, network.wires, game.remote);
    remote.start();
    remote.hear("que faire", true);
    remote.run(10);
    expect(network.sockets).toEqual([]);
    expect(remote.claims("que faire")).toBe(false);
    expect(remote.claims("code")).toBe(false);
    expect(remote.linkStatus()).toBeNull();
    expect(remote.panel().shown).toBe(false);
    expect(remote.press("Digit1", true)).toBe(false);
    expect(game.said).toEqual([]);
  });
});

describe("the link of the QG", () => {
  it("opens once started, and tells the pairing code on the Minitel and in the menu", () => {
    const { remote, sockets, pair, game } = online();
    expect(remote.linkStatus()).toBe("Liaison QG : hors ligne");
    remote.start();
    remote.start();
    expect(sockets.map(({ url }) => url)).toEqual(["ws://backend:8080/api/link"]);
    pair();
    expect(game.said).toEqual([["LIAISON QG : CODE K7QX2M", "DONNE CE CODE AU QG."]]);
    expect(remote.linkStatus()).toBe("Liaison QG : code K7QX2M");
    sockets[0].handlers.close();
    expect(remote.linkStatus()).toBe("Liaison QG : hors ligne");
    expect(game.said).toHaveLength(1);
  });

  it("answers a question on the link at once, even during the tutorial", () => {
    const { remote, pair, game } = online();
    game.tutorial = true;
    expect(remote.claims("CODE")).toBe(true);
    remote.hear("CODE", true);
    remote.start();
    pair();
    game.state = sleeping(game.state);
    remote.hear("QG", true);
    expect(game.said).toEqual([
      ["LIAISON QG : HORS LIGNE."],
      ["LIAISON QG : CODE K7QX2M", "DONNE CE CODE AU QG."],
      ["LIAISON QG : CODE K7QX2M", "DONNE CE CODE AU QG.", "LIAISON SATELLITE COUPEE : ANTENNE EN VEILLE."],
    ]);
  });

  it("reads the live mission for the QG, while the satellite link works", () => {
    const { remote, pair, game } = online();
    remote.start();
    const call = pair();
    game.remote.dispatch({ type: "deploy", machine: "mule", deployed: true });
    const robots = call("etat_robots");
    expect(robots.ok).toBe(true);
    expect(robots.data).toMatchObject({ machines: [{ id: "mule", deployed: true }, {}, {}, {}] });
    expect(call("ouvrir_porte")).toMatchObject({ ok: false, error: "Outil inconnu." });
    game.state = sleeping(game.state);
    expect(call("etat_robots")).toMatchObject({ ok: false, error: "Liaison satellite coupée : antenne en veille." });
  });

  it("proposes the orders of the QG after the delay of the link, for Stéphane to accept or refuse", () => {
    const { remote, pair, game } = online();
    remote.start();
    const call = pair();
    remote.run(100);
    const pending = call("basculer_veille", { appareil: "lab", veille: true });
    expect(pending).toMatchObject({ ok: true, data: { status: "pending" } });
    expect(pending.data?.message).toContain("« Mettre le labo en veille »");
    call("envoyer_ordre", { ordre: "deployer", machine: "mule" });
    remote.run(100 + QG_LATENCY - 0.5);
    expect(remote.panel().shown).toBe(false);
    remote.run(100 + QG_LATENCY);
    expect(remote.panel()).toEqual({
      shown: true,
      source: "Le QG propose",
      order: "Mettre le labo en veille",
      reason: "",
      seconds: PROPOSAL_SECONDS,
      effect: effectLines(compare(game.state, { type: "standby", device: "lab", standby: true })),
      time: `${PROPOSAL_SECONDS} s pour répondre`,
      answerable: true,
    });
    expect(remote.press("KeyP", true)).toBe(false);
    expect(remote.press("Digit1", false)).toBe(false);
    expect(remote.press("Digit1", true)).toBe(true);
    expect(game.state.devices.lab.standby).toBe(true);
    remote.run(104);
    expect(remote.panel().order).toBe("Déployer la mule");
    expect(remote.press("Numpad2", true)).toBe(true);
    expect(game.dispatched).toEqual([{ type: "standby", device: "lab", standby: true }]);
    expect(remote.press("Digit2", true)).toBe(false);
    expect(game.said).toHaveLength(1);
  });

  it("projects the effect of the order shown again every few seconds, and none for an impossible one", () => {
    const { remote, pair, game } = online();
    remote.start();
    const call = pair();
    call("basculer_veille", { appareil: "lab", veille: true });
    remote.run(QG_LATENCY);
    const first = remote.panel().effect;
    expect(first.length).toBeGreaterThan(0);
    game.state = { ...game.state, resources: { ...game.state.resources, energy: 12 } };
    remote.run(QG_LATENCY + 1);
    expect(remote.panel().effect).toBe(first);
    remote.run(QG_LATENCY + 2);
    expect(remote.panel().effect).not.toEqual(first);
    game.state = applyCommand(game.state, { type: "standby", device: "lab", standby: true });
    remote.run(QG_LATENCY + 4);
    expect(remote.panel().effect).toEqual([]);
    remote.restart();
    expect(remote.panel().effect).toEqual([]);
  });

  it("refuses orders beyond a short queue", () => {
    const { remote, pair } = online();
    remote.start();
    const call = pair();
    const orders = [
      { ordre: "replier_panneaux" },
      { ordre: "freiner_eoliennes" },
      { ordre: "demarrer_groupe" },
      { ordre: "deployer", machine: "mule" },
      { ordre: "rappeler", machine: "drone1" },
    ];
    const answers = orders.map((args) => call("envoyer_ordre", args));
    expect(answers.map(({ ok }) => ok)).toEqual([true, true, true, true, false]);
    expect(answers[4].error).toBe("Stéphane a déjà trop d'ordres à valider : réessayez plus tard.");
  });
});

describe("MIRA's suggestions", () => {
  const advice = (fields: Partial<Suggestion> & Pick<Suggestion, "id">): Suggestion => ({
    priority: "urgent",
    text: "La mule est en panne au camp : répare-la.",
    command: null,
    hint: "",
    effect: [],
    crisis: null,
    ...fields,
  });
  const REPAIR = advice({ id: "repair-mule", command: { type: "deploy", machine: "drone2", deployed: true } });
  const HINT = advice({ id: "forecast-1-900", priority: "useful", text: "Tempête prévue.", hint: "Attends l'alerte." });

  function offline() {
    const game = fakeGame();
    return { game, remote: createRemote(undefined, fakeWires().wires, game.remote) };
  }

  it("puts an order to Stéphane with why, writes it on the Minitel, and takes O or N anywhere", () => {
    const { game, remote } = offline();
    remote.run(5);
    remote.advise([REPAIR]);
    expect(game.said).toEqual([["LA MULE EST EN PANNE AU CAMP : REPARE-LA."]]);
    remote.run(5);
    expect(remote.panel()).toMatchObject({
      shown: true,
      source: "MIRA · urgent",
      order: "Déployer le drone 2",
      reason: "La mule est en panne au camp : répare-la.",
      time: `${PROPOSAL_SECONDS} s pour répondre`,
      answerable: true,
    });
    remote.advise([REPAIR]);
    expect(game.said).toHaveLength(1);
    expect(remote.press("KeyO", false)).toBe(true);
    expect(game.dispatched).toEqual([{ type: "deploy", machine: "drone2", deployed: true }]);
    remote.run(20);
    remote.advise([advice({ id: "other", command: { type: "repair", machine: "mule" } })]);
    remote.run(20);
    expect(remote.panel().shown).toBe(true);
    expect(remote.press("KeyN", false)).toBe(true);
    expect(game.said.at(-1)).toEqual(["ENTENDU, JE N'Y TOUCHE PAS."]);
  });

  it("takes back what is no longer true", () => {
    const { remote } = offline();
    remote.advise([REPAIR]);
    remote.run(1);
    expect(remote.panel().shown).toBe(true);
    remote.advise([]);
    expect(remote.panel().shown).toBe(false);
  });

  it("shows the most pressing step with nothing to accept, while no proposal is shown and it stands", () => {
    const { game, remote } = offline();
    remote.advise([HINT]);
    expect(game.said).toEqual([["TEMPETE PREVUE.", "ATTENDS L'ALERTE."]]);
    expect(remote.panel()).toEqual({
      shown: true,
      source: "MIRA conseille",
      order: "Tempête prévue.",
      reason: "Attends l'alerte.",
      seconds: null,
      effect: [],
      time: "",
      answerable: false,
    });
    expect(remote.press("KeyO", false)).toBe(false);
    remote.run(600);
    remote.advise([HINT]);
    expect(remote.panel().shown).toBe(true);
    expect(game.said).toHaveLength(1);
    remote.restart();
    expect(remote.panel().shown).toBe(false);
    remote.advise([HINT]);
    expect(remote.panel().shown).toBe(true);
    remote.advise([]);
    expect(remote.panel().shown).toBe(false);
  });

  it("shows the countdown of the crisis an advice answers, for as long as it is open", () => {
    const { game, remote } = offline();
    game.state = openCrisis(game.state, "sandstorm");
    const choose = advice({
      id: "crisis-1",
      priority: "vital",
      crisis: 1,
      command: { type: "choose", crisis: 1, option: 0 },
    });
    remote.advise([choose]);
    remote.run(100);
    expect(remote.panel()).toMatchObject({
      source: "MIRA · vital",
      seconds: null,
      time: "Sans réponse dans 30 s : « Continuer et prendre le risque »",
    });
    game.state = { ...game.state, crises: [] };
    expect(remote.panel().time).toBe("");
  });

  it("presents a crisis on the Minitel as it opens, then tells how it closed, whoever closed it", () => {
    const { game, remote } = offline();
    game.state = openCrisis(openCrisis(game.state, "sandstorm"), "snake");
    const choose = (crisis: number, option: number) =>
      advice({ id: `crisis-${crisis}`, priority: "vital", crisis, command: { type: "choose", crisis, option } });
    remote.advise([choose(1, 0)]);
    expect(game.said[0].slice(0, 2)).toEqual([
      "ALERTE : TEMPETE DE SABLE SUR LE CAMP.",
      "LE SABLE CASSE CE QUI RESTE DEHORS : ROBOTS, PANNEAUX, EOLIENNES.",
    ]);
    expect(game.said[0]).toContain("JE CONSEILLE 1.");
    remote.run(1);
    expect(remote.press("KeyO", false)).toBe(true);
    remote.advise([]);
    expect(game.said[1]).toEqual([
      "CHOIX 1 : TOUT METTRE A L'ABRI : RAPPELER LES ROBOTS, REPLIER LES PANNEAUX, FREINER LES EOLIENNES.",
      expect.stringMatching(/^CE SOIR : /),
    ]);
    game.state = runCountdown(game.state, 30);
    remote.advise([]);
    expect(game.said[2]).toEqual([
      "TU N'AS PAS REPONDU : CH2019 : SERPENT PRES DU CAMP.",
      "SANS REPONSE, C'EST 3 : CONTINUER LE TRAVAIL.",
      "CHAQUE ROBOT DEHORS A 35 % DE RISQUE D'ETRE ENDOMMAGE.",
    ]);
    remote.advise([]);
    expect(game.said).toHaveLength(3);
    remote.restart();
    game.state = decide(openCrisis(startMission(1), "kit"), 1, 0);
    remote.advise([]);
    expect(game.said[3][0]).toBe("CHOIX 1 : REPARER AVANT LE DEPART.");
  });

  it("forgets what was said on a restart", () => {
    const { game, remote } = offline();
    remote.advise([REPAIR]);
    remote.restart();
    remote.advise([REPAIR]);
    expect(game.said).toHaveLength(2);
  });
});

describe("MIRA through the gateway", () => {
  it("claims the open questions once the tutorial is over", () => {
    const { remote, game } = online();
    game.tutorial = true;
    expect(remote.claims("que faire")).toBe(false);
    game.tutorial = false;
    expect(remote.claims("que faire")).toBe(true);
  });

  it("thinks, then writes the answer of the model in a few lines of the tube", async () => {
    const { remote, game, bodies } = online({
      kind: "answer",
      text: `Bois de l'eau, Stéphane. ${"Encore ".repeat(40)}`,
    });
    remote.hear("que faire", false);
    remote.hear("que faire", true);
    expect(game.said).toEqual([["..."]]);
    await settle();
    expect(bodies).toEqual([{ question: "que faire", snapshot: missionSnapshot(game.state), history: [] }]);
    const answer = game.said[1];
    expect(answer).toHaveLength(1);
    expect(answer[0].startsWith("BOIS DE L'EAU, STEPHANE. ENCORE")).toBe(true);
    expect(answer[0].length).toBeLessThanOrEqual(160);
  });

  it("falls back to the scripted reply", async () => {
    const { remote, game } = online({ kind: "fallback", reason: "disabled" });
    remote.hear("que faire", true);
    await settle();
    expect(game.said).toEqual([["..."], UNKNOWN]);
  });

  it("drops an answer to a mission started over", async () => {
    const { remote, game } = online({ kind: "answer", text: "Trop tard." });
    remote.hear("que faire", true);
    remote.restart();
    await settle();
    expect(game.said).toEqual([["..."]]);
  });

  it("proposes the order the model chose, and tells when it is refused or left unanswered", async () => {
    const recall = { kind: "tool", tool: "envoyer_ordre", args: { ordre: "rappeler", machine: "drone1" } };
    const { remote, game } = online(recall, recall);
    remote.run(10);
    remote.hear("rentre le drone", true);
    await settle();
    expect(game.said[1]).toEqual(["JE PROPOSE : RAPPELER LE DRONE 1.", "O : OUI. N : NON."]);
    remote.run(10);
    expect(remote.panel()).toMatchObject({ shown: true, source: "MIRA propose", order: "Rappeler le drone 1" });
    expect(remote.answer(false)).toBe(true);
    expect(game.said[2]).toEqual(["ENTENDU, JE N'Y TOUCHE PAS."]);
    remote.hear("rentre le drone", true);
    await settle();
    remote.run(11);
    remote.run(11 + PROPOSAL_SECONDS);
    expect(game.said.at(-1)).toEqual(["PAS DE REPONSE : J'ABANDONNE L'ORDRE."]);
    expect(game.dispatched).toEqual([]);
  });

  it("carries out an accepted order, unless it became impossible", async () => {
    const recall = { kind: "tool", tool: "envoyer_ordre", args: { ordre: "rappeler", machine: "drone1" } };
    const { remote, game } = online(recall, recall);
    remote.hear("rentre le drone", true);
    remote.hear("rentre le drone", true);
    await settle();
    remote.run(1);
    expect(remote.answer(true)).toBe(true);
    expect(game.dispatched).toEqual([{ type: "deploy", machine: "drone1", deployed: false }]);
    remote.run(2);
    expect(remote.answer(true)).toBe(true);
    expect(game.said.at(-1)).toEqual(["ORDRE IMPOSSIBLE : LE DRONE 1 EST DEJA AU CAMP."]);
    expect(game.dispatched).toHaveLength(1);
  });

  it("sends the last exchanges with each question, and forgets them on a restart", async () => {
    const answers = [1, 2, 3, 4, 5].map((rank) => ({ kind: "answer", text: `Réponse ${rank}.` }));
    const recall = { kind: "tool", tool: "envoyer_ordre", args: { ordre: "rappeler", machine: "drone1" } };
    const { remote, bodies } = online(recall, ...answers);
    for (const question of ["q0", "q1", "q2", "q3", "q4"]) {
      remote.hear(question, true);
      await settle();
    }
    const history = (rank: number) => (bodies[rank] as { history: unknown[] }).history;
    expect(history(1)).toEqual([{ question: "q0", answer: "Je propose : Rappeler le drone 1." }]);
    expect(history(4)).toEqual([
      { question: "q1", answer: "REPONSE 1." },
      { question: "q2", answer: "REPONSE 2." },
      { question: "q3", answer: "REPONSE 3." },
    ]);
    remote.restart();
    remote.hear("q5", true);
    await settle();
    expect(history(5)).toEqual([]);
  });

  it("writes a projection the model asked for, then its conclusion, without proposing anything", async () => {
    const asked = { kind: "tool", tool: "projeter", args: { appareil: "lab", veille: true } };
    const { remote, game, bodies } = online(asked, { kind: "answer", text: "Coupe le labo, Stéphane." });
    remote.hear("et si je coupe le labo ?", true);
    await settle();
    await settle();
    const lines = game.said[1];
    expect(lines[0]).toBe("METTRE LE LABO EN VEILLE :");
    expect(lines[1]).toMatch(/^ENERGIE CE SOIR/);
    expect(game.said[2]).toEqual(["COUPE LE LABO, STEPHANE."]);
    expect(remote.panel().shown).toBe(false);
    expect(bodies[1]).toMatchObject({ question: "et si je coupe le labo ?", projection: lines.join(" "), history: [] });
    remote.hear("et maintenant ?", true);
    expect((bodies[2] as { history: unknown[] }).history).toEqual([
      { question: "et si je coupe le labo ?", answer: `${lines.join(" ")} COUPE LE LABO, STEPHANE.` },
    ]);
  });

  it("keeps the projection alone when the conclusion does not come, and drops it on a restart", async () => {
    const asked = { kind: "tool", tool: "projeter", args: { ordre: "demarrer_groupe" } };
    let conclude = (_reply: unknown): void => undefined;
    const late = new Promise((resolve) => {
      conclude = resolve;
    });
    const { remote, game } = online(asked, { kind: "fallback" }, asked, late);
    remote.hear("et le groupe ?", true);
    await settle();
    await settle();
    expect(game.said).toHaveLength(2);
    expect(game.said[1][0]).toBe("DEMARRER LE GROUPE ELECTROGENE :");
    remote.hear("et le groupe ?", true);
    await settle();
    expect(game.said).toHaveLength(4);
    remote.restart();
    conclude({ kind: "answer", text: "Trop tard." });
    await settle();
    expect(game.said).toHaveLength(4);
  });

  it("tells why a projection is impossible", async () => {
    const asked = { kind: "tool", tool: "projeter", args: { ordre: "arreter_groupe" } };
    const { remote, game } = online(asked);
    remote.hear("et sans le groupe ?", true);
    await settle();
    expect(game.said[1]).toEqual(["PROJECTION IMPOSSIBLE : LE GROUPE EST DEJA ARRETE."]);
  });

  it("answers by script an order it cannot propose", async () => {
    const { remote, game } = online({ kind: "tool", tool: "envoyer_ordre", args: { ordre: "deplier_panneaux" } });
    remote.hear("deplie", true);
    await settle();
    expect(game.said).toEqual([["..."], UNKNOWN]);
  });
});

describe("BROWSER_WIRES", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses the fetch and the timers of the browser", async () => {
    const fetch = vi.fn(async () => ({ status: 200, json: async () => ({}) }));
    const setTimeout = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("setTimeout", setTimeout);
    const signal = new AbortController().signal;
    await BROWSER_WIRES.fetch("http://b/api/session", { method: "POST", signal });
    const run = () => undefined;
    BROWSER_WIRES.delay(8000, run);
    expect(fetch).toHaveBeenCalledWith("http://b/api/session", { method: "POST", signal });
    expect(setTimeout).toHaveBeenCalledWith(run, 8000);
  });
});
