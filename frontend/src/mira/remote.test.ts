import { afterEach, describe, expect, it, vi } from "vitest";
import { applyCommand, type Command } from "../game/commands";
import { decide, openCrisis, runCountdown } from "../game/decisions";
import { type MissionState, startMission } from "../game/state";
import type { Tone } from "../scene/screens";
import type { Fetcher } from "./gateway";
import type { Connect, SocketHandlers } from "./link";
import { PROPOSAL_SECONDS } from "./proposals";
import { BROWSER_WIRES, createRemote, isLinkQuestion, QG_LATENCY, type RemoteGame } from "./remote";
import { missionSnapshot } from "./snapshot";
import type { Suggestion } from "./suggestions";

const ANSWER = `O : OUI. N : NON. (${PROPOSAL_SECONDS} S)`;
const UNKNOWN = ["JE N'AI PAS COMPRIS.", "ESSAIE : METEO, ETAT, ALERTES, ROBOTS."];

/** Lets the promises of the fake network settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A game whose mission follows the orders dispatched, and which keeps what MIRA said, its alerts included. */
function fakeGame() {
  const said: string[][] = [];
  /** The tone of each thing said, an alert as "alert". */
  const tones: (Tone | undefined)[] = [];
  const dispatched: Command[] = [];
  const game = { state: startMission(2019), tutorial: false, said, tones, dispatched, alerted: 0 };
  const remote: RemoteGame = {
    mission: () => game.state,
    dispatch: (command) => {
      dispatched.push(command);
      game.state = applyCommand(game.state, command);
    },
    say: (lines, tone) => {
      said.push([...lines]);
      tones.push(tone);
    },
    alert: (lines) => {
      game.alerted += 1;
      said.push([...lines]);
      tones.push("alert");
    },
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
    expect(remote.proposing()).toBe(false);
    expect(remote.press("Digit1", true)).toBe(false);
    expect(game.said).toEqual([]);
  });
});

describe("the link of the QG", () => {
  it("opens once started, and tells the pairing code in the menu, without a word on the Minitel", () => {
    const { remote, sockets, pair, game } = online();
    expect(remote.linkStatus()).toBe("Liaison QG : hors ligne");
    remote.start();
    remote.start();
    expect(sockets.map(({ url }) => url)).toEqual(["ws://backend:8080/api/link"]);
    pair();
    expect(remote.linkStatus()).toBe("Liaison QG : code K7QX2M");
    sockets[0].handlers.close();
    expect(remote.linkStatus()).toBe("Liaison QG : hors ligne");
    expect(game.said).toEqual([]);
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
    expect(remote.proposing()).toBe(false);
    remote.run(100 + QG_LATENCY);
    expect(remote.proposing()).toBe(true);
    expect(game.said).toEqual([["LE QG PROPOSE : METTRE LE LABO EN VEILLE.", ANSWER]]);
    expect(remote.press("KeyP", true)).toBe(false);
    expect(remote.press("Digit1", false)).toBe(false);
    expect(remote.press("Digit1", true)).toBe(true);
    expect(game.state.devices.lab.standby).toBe(true);
    expect(game.said.at(-1)).toEqual(["C'EST FAIT : METTRE LE LABO EN VEILLE."]);
    remote.run(104);
    expect(game.said.at(-1)).toEqual(["LE QG PROPOSE : DEPLOYER LA MULE.", ANSWER]);
    expect(remote.press("Numpad2", true)).toBe(true);
    expect(game.dispatched).toEqual([{ type: "standby", device: "lab", standby: true }]);
    expect(game.said.at(-1)).toEqual(["ENTENDU, JE N'Y TOUCHE PAS."]);
    expect(remote.press("Digit2", true)).toBe(false);
    expect(game.said).toHaveLength(4);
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

  it("writes why and the order she proposes on the Minitel at once, with the keys, and takes O or N anywhere", () => {
    const { game, remote } = offline();
    remote.run(5);
    remote.advise([REPAIR]);
    expect(game.said).toEqual([]);
    remote.run(5);
    expect(remote.proposing()).toBe(true);
    expect(game.said).toEqual([["LA MULE EST EN PANNE AU CAMP : REPARE-LA.", "JE PROPOSE : DEPLOYER LE DRONE 2.", ANSWER]]);
    expect(game.tones).toEqual(["question"]);
    remote.advise([REPAIR]);
    remote.run(6);
    expect(game.said).toHaveLength(1);
    expect(remote.press("KeyO", false)).toBe(true);
    expect(game.dispatched).toEqual([{ type: "deploy", machine: "drone2", deployed: true }]);
    remote.run(20);
    remote.advise([advice({ id: "other", command: { type: "repair", machine: "mule" } })]);
    remote.run(20);
    expect(remote.proposing()).toBe(true);
    expect(remote.press("KeyN", false)).toBe(true);
    expect(game.said.at(-1)).toEqual(["ENTENDU, JE N'Y TOUCHE PAS."]);
  });

  it("takes O, OUI, N or NON typed on the Minitel as the answer to the proposal shown, without a backend", () => {
    const { game, remote } = offline();
    expect(remote.claims("o")).toBe(false);
    remote.advise([REPAIR]);
    remote.run(5);
    expect(remote.claims("météo")).toBe(false);
    expect(remote.claims(" oui ")).toBe(true);
    remote.hear("oui", true);
    expect(game.dispatched).toEqual([{ type: "deploy", machine: "drone2", deployed: true }]);
    expect(game.said.at(-1)).toEqual(["C'EST FAIT : DEPLOYER LE DRONE 2."]);
    expect(remote.proposing()).toBe(false);
    remote.run(20);
    remote.advise([advice({ id: "other", command: { type: "repair", machine: "mule" } })]);
    remote.run(20);
    remote.hear("N", true);
    expect(game.said.at(-1)).toEqual(["ENTENDU, JE N'Y TOUCHE PAS."]);
    expect(game.dispatched).toHaveLength(1);
  });

  const ROUTES = advice({
    id: "objective-rover",
    text: "Où envoyer la mule ?",
    command: { type: "economy", on: true },
    choices: [
      { label: "Belvédère : 24 min", command: { type: "economy", on: true } },
      { label: "Embouchure : 57 min", command: { type: "deploy", machine: "drone2", deployed: true } },
      { label: "Source : 76 min, +6 L eau, chaud", command: { type: "standby", device: "lab", standby: true } },
    ],
  });
  const ROUTE_LINES = ["1 : BELVEDERE : 24 MIN", "2 : EMBOUCHURE : 57 MIN", "3 : SOURCE : 76 MIN, +6 L EAU, CHAUD"];

  /** A remote with the question of the routes on the tube. */
  function asked() {
    const { game, remote } = offline();
    remote.advise([ROUTES]);
    remote.run(5);
    return { game, remote };
  }

  it("asks a question with several answers by their numbers, and takes the number typed on the Minitel", () => {
    const { game, remote } = asked();
    expect(game.said).toEqual([["OU ENVOYER LA MULE ?", ...ROUTE_LINES, "TAPE 1, 2 OU 3. N : NON. (60 S)"]]);
    expect(game.tones).toEqual(["question"]);
    expect(remote.claims("4")).toBe(false);
    expect(remote.claims("AIDE", true)).toBe(false);
    expect(remote.claims("2", true)).toBe(true);
    expect(remote.claims(" 2 ")).toBe(true);
    remote.hear("2", true);
    expect(game.dispatched).toEqual([{ type: "deploy", machine: "drone2", deployed: true }]);
    expect(game.said.at(-1)).toEqual(["C'EST FAIT : DEPLOYER LE DRONE 2."]);
    expect(remote.proposing()).toBe(false);
  });

  it("takes the number keys at the seat only, O for the first answer and N for none", () => {
    const seated = asked();
    expect(seated.remote.press("Digit3", false)).toBe(false);
    expect(seated.remote.press("Numpad4", true)).toBe(false);
    expect(seated.remote.press("Numpad3", true)).toBe(true);
    expect(seated.game.dispatched).toEqual([{ type: "standby", device: "lab", standby: true }]);
    const first = asked();
    expect(first.remote.press("KeyO", false)).toBe(true);
    expect(first.game.dispatched).toEqual([{ type: "economy", on: true }]);
    const none = asked();
    none.remote.hear("non", true);
    expect(none.game.dispatched).toEqual([]);
    expect(none.game.said.at(-1)).toEqual(["ENTENDU, JE N'Y TOUCHE PAS."]);
  });

  it("asks the question with several answers again after something else was typed", () => {
    const { game, remote } = asked();
    remote.run(9);
    remote.hear("météo", false);
    expect(game.said.at(-1)).toEqual(["J'ATTENDS TON CHOIX :", ...ROUTE_LINES, "TAPE 1, 2 OU 3. N : NON. (56 S)"]);
  });

  it("takes a number for a while once the question with several answers ran out, but for no crisis", () => {
    const { game, remote } = asked();
    remote.run(65);
    expect(remote.proposing()).toBe(false);
    expect(game.said.at(-1)).toEqual(["PAS DE REPONSE. TAPE ENCORE UN CHIFFRE DE 1 A 3 SI TU VEUX."]);
    expect(remote.claims("1")).toBe(true);
    remote.hear("1", true);
    expect(game.dispatched).toEqual([{ type: "economy", on: true }]);
    expect(remote.claims("2")).toBe(false);
    const gone = asked();
    gone.remote.run(65);
    gone.remote.run(125);
    expect(gone.remote.claims("1")).toBe(false);
    const crisis = asked();
    crisis.remote.run(65);
    crisis.game.state = openCrisis(crisis.game.state, "snake");
    expect(crisis.remote.claims("1")).toBe(false);
    expect(crisis.remote.press("Digit1", true)).toBe(false);
  });

  it("keeps to O and N for a question with one answer: a number typed is no answer to it", () => {
    const { game, remote } = offline();
    remote.advise([{ ...ROUTES, choices: ROUTES.choices?.slice(0, 1) }]);
    remote.run(5);
    expect(game.said).toEqual([["OU ENVOYER LA MULE ?", "JE PROPOSE : PASSER LE CAMP EN MODE ECONOMIE.", ANSWER]]);
    expect(remote.claims("1")).toBe(false);
    expect(remote.press("Digit2", true)).toBe(true);
    expect(game.dispatched).toEqual([]);
  });

  it("takes back what is no longer true", () => {
    const { remote } = offline();
    remote.advise([REPAIR]);
    remote.run(1);
    expect(remote.proposing()).toBe(true);
    remote.advise([]);
    expect(remote.proposing()).toBe(false);
  });

  it("writes a step without an order on the Minitel once, with nothing to accept", () => {
    const { game, remote } = offline();
    remote.advise([HINT]);
    remote.run(1);
    expect(game.said).toEqual([["TEMPETE PREVUE.", "ATTENDS L'ALERTE."]]);
    expect(remote.proposing()).toBe(false);
    expect(remote.press("KeyO", false)).toBe(false);
    remote.advise([HINT]);
    expect(game.said).toHaveLength(1);
  });

  it("speaks of the crisis alone while one is open: she cuts herself short, and the rest comes up once it is closed", () => {
    const { game, remote } = offline();
    game.state = openCrisis(game.state, "sandstorm");
    const choose = advice({ id: "crisis-1", priority: "vital", crisis: 1, command: { type: "choose", crisis: 1, option: 0 } });
    remote.advise([HINT, choose]);
    expect(game.alerted).toBe(1);
    expect(game.said).toHaveLength(1);
    expect(game.said[0][0]).toBe("!! TEMPETE DE SABLE SUR LE CAMP");
    remote.advise([HINT, choose]);
    expect(game.said).toHaveLength(1);
    game.state = applyCommand(game.state, { type: "choose", crisis: 1, option: 0 });
    remote.advise([HINT]);
    expect(game.said.at(-1)).toEqual(["TEMPETE PREVUE.", "ATTENDS L'ALERTE."]);
    expect(game.alerted).toBe(1);
  });

  it("presents a crisis on the Minitel as it opens, then tells how it closed, whoever closed it", () => {
    const { game, remote } = offline();
    game.state = openCrisis(openCrisis(game.state, "sandstorm"), "snake");
    const choose = (crisis: number, option: number) =>
      advice({ id: `crisis-${crisis}`, priority: "vital", crisis, command: { type: "choose", crisis, option } });
    remote.advise([choose(1, 0)]);
    expect(game.said[0][0]).toBe("!! TEMPETE DE SABLE SUR LE CAMP");
    expect(game.said[0].at(-1)).toBe("TAPE 1, 2 OU 3 - CONSEIL 1 - 30 S");
    remote.run(1);
    expect(game.said).toHaveLength(1);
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

  it("writes nothing else while a proposal waits: the orders queue up and come whole, the rest after the answer", () => {
    const { game, remote } = offline();
    const REPAIR_MULE = advice({ id: "repair-mule-2", text: "Répare la mule.", command: { type: "repair", machine: "mule" } });
    remote.advise([REPAIR]);
    remote.run(5);
    expect(game.said).toHaveLength(1);
    // Spaced out as ever: the next order is due 10 s after the last thing she brought up.
    remote.run(15);
    remote.advise([REPAIR, HINT, REPAIR_MULE]);
    remote.run(16);
    remote.advise([REPAIR, HINT, REPAIR_MULE]);
    expect(game.said).toHaveLength(1);
    expect(remote.press("KeyN", false)).toBe(true);
    expect(game.said.at(-1)).toEqual(["ENTENDU, JE N'Y TOUCHE PAS."]);
    remote.run(17);
    expect(game.said.at(-1)).toEqual(["REPARE LA MULE.", "JE PROPOSE : REPARER LA MULE.", ANSWER]);
    remote.advise([HINT, REPAIR_MULE]);
    expect(game.said).toHaveLength(3);
    remote.run(17 + PROPOSAL_SECONDS);
    expect(game.said.at(-1)).toEqual(["PAS DE REPONSE : J'ABANDONNE L'ORDRE."]);
    remote.advise([HINT, REPAIR_MULE]);
    expect(game.said.at(-1)).toEqual(["TEMPETE PREVUE.", "ATTENDS L'ALERTE."]);
  });

  it("puts the question shown aside for an alert, which O answers, and asks it again whole once the crisis is closed", () => {
    const { game, remote } = offline();
    remote.advise([REPAIR]);
    remote.run(5);
    game.state = openCrisis(game.state, "sandstorm");
    const choose = advice({ id: "crisis-1", priority: "vital", crisis: 1, command: { type: "choose", crisis: 1, option: 0 } });
    remote.advise([REPAIR, choose]);
    expect(game.alerted).toBe(1);
    expect(game.tones.at(-1)).toBe("alert");
    remote.run(6);
    expect(game.said).toHaveLength(2);
    expect(remote.proposing()).toBe(true);
    expect(remote.press("KeyO", false)).toBe(true);
    expect(game.dispatched).toEqual([{ type: "choose", crisis: 1, option: 0 }]);
    remote.advise([REPAIR]);
    expect(game.said.at(-1)?.[0]).toMatch(/^CHOIX 1 : /);
    remote.run(7);
    expect(game.said.at(-1)).toEqual(["LA MULE EST EN PANNE AU CAMP : REPARE-LA.", "JE PROPOSE : DEPLOYER LE DRONE 2.", ANSWER]);
  });

  it("asks again the question waiting after answering what Stéphane typed, with the seconds left", () => {
    const { game, remote } = offline();
    remote.hear("meteo", false);
    expect(game.said).toEqual([]);
    remote.advise([REPAIR]);
    remote.run(5);
    remote.run(12.5);
    remote.hear("meteo", false);
    expect(game.said.at(-1)).toEqual(["J'ATTENDS TA REPONSE : DEPLOYER LE DRONE 2 ?", "O : OUI. N : NON. (13 S)"]);
    expect(game.tones.at(-1)).toBe("question");
  });

  it("asks nothing again during a crisis, whose alert stays the question", () => {
    const { game, remote } = offline();
    game.state = openCrisis(game.state, "sandstorm");
    remote.advise([advice({ id: "crisis-1", priority: "vital", crisis: 1, command: { type: "choose", crisis: 1, option: 0 } })]);
    remote.run(1);
    remote.hear("meteo", false);
    expect(game.said).toHaveLength(1);
  });

  it("forgets what was said on a restart", () => {
    const { game, remote } = offline();
    remote.advise([HINT]);
    remote.restart();
    remote.advise([HINT]);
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
    remote.run(10);
    expect(game.said[1]).toEqual(["JE PROPOSE : RAPPELER LE DRONE 1.", ANSWER]);
    expect(remote.press("KeyN", false)).toBe(true);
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
    expect(remote.press("KeyO", false)).toBe(true);
    expect(game.dispatched).toEqual([{ type: "deploy", machine: "drone1", deployed: false }]);
    remote.run(2);
    expect(remote.press("KeyO", false)).toBe(true);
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
    expect(remote.proposing()).toBe(false);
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

  it("asks again the question waiting after each answer, a projection once concluded", async () => {
    const asked = { kind: "tool", tool: "projeter", args: { appareil: "lab", veille: true } };
    const impossible = { kind: "tool", tool: "projeter", args: { ordre: "arreter_groupe" } };
    const replies = [{ kind: "answer", text: "Il fait chaud." }, asked, { kind: "answer", text: "Coupe-le." }, impossible];
    const { remote, game, pair } = online(...replies);
    remote.start();
    pair()("basculer_veille", { appareil: "climate", veille: true });
    remote.run(QG_LATENCY);
    const again = ["J'ATTENDS TA REPONSE : METTRE LA CLIMATISATION EN VEILLE ?", ANSWER];
    remote.hear("il fait chaud ?", true);
    await settle();
    expect(game.said.slice(-2)).toEqual([["IL FAIT CHAUD."], again]);
    remote.hear("et le labo ?", true);
    await settle();
    await settle();
    expect(game.said.at(-3)?.[0]).toBe("METTRE LE LABO EN VEILLE :");
    expect(game.said.slice(-2)).toEqual([["COUPE-LE."], again]);
    remote.hear("et sans le groupe ?", true);
    await settle();
    expect(game.said.slice(-2)).toEqual([["PROJECTION IMPOSSIBLE : LE GROUPE EST DEJA ARRETE."], again]);
    remote.hear("code", true);
    expect(game.said.slice(-2)).toEqual([["LIAISON QG : CODE K7QX2M", "DONNE CE CODE AU QG."], again]);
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
