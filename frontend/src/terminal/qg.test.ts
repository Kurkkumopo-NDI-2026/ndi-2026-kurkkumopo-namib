import { describe, expect, it } from "vitest";
import { Game } from "./game";
import type { Args, CallTool, Outcome } from "./headquarters";
import { headquartersPage, wrap } from "./qg";

const URL = "https://mirage.test";
const PLAIN = { url: URL, color: false };

const MISSION = {
  day: 2,
  time: "10:10",
  resources: { energy: 5.2, water: 9, fuel: 7, parts: 2 },
  explorer: { hydration: 64, temperature: 37.8 },
  camp: { panelsFolded: false, turbinesBraked: true, generatorOn: false },
  standby: ["lab"],
  objective: { label: "Nettoyer les panneaux solaires", progress: 0.4 },
};
const ALERTS = { crises: [{ id: 3, title: "Tempête de sable", secondsLeft: 40, options: [{ label: "S'abriter" }, { label: "Continuer" }] }] };
const ROBOTS = {
  machines: [
    { id: "mule", label: "Mule QrX16", battery: 88, status: "degraded", deployed: true },
    { id: "drone1", label: "Drone 1", battery: 100, status: "ok", deployed: false },
  ],
};

interface Call {
  readonly code: string;
  readonly tool: string;
  readonly args: Args;
}

function site(answers: Readonly<Record<string, Outcome>> = {}): { call: CallTool; calls: Call[] } {
  const calls: Call[] = [];
  const reads: Readonly<Record<string, Outcome>> = {
    lire_etat_mission: { ok: true, data: MISSION },
    lister_alertes: { ok: true, data: ALERTS },
    etat_robots: { ok: true, data: ROBOTS },
    envoyer_ordre: { ok: true, data: { status: "pending", message: "Ordre « Démarrer le groupe » proposé à Stéphane." } },
    ...answers,
  };
  const call: CallTool = async (code, tool, args) => {
    calls.push({ code, tool, args });
    return reads[tool];
  };
  return { call, calls };
}

function linked(): Game {
  const game = new Game();
  game.link = "AB12CD";
  return game;
}

async function page(game: Game, body: string | null, call: CallTool, color = false): Promise<string> {
  const method = body === null ? "GET" : "POST";
  return (await headquartersPage(game, method, new URLSearchParams(body ?? ""), { ...PLAIN, color }, call)).join("\n");
}

describe("headquartersPage", () => {
  it("explains how to link the terminal to the game of the site", async () => {
    const text = await page(new Game(), null, site().call);
    expect(text).toContain("« Liaison QG : code XXXXXX »");
    expect(text).toContain(`curl -d code=XXXXXX ${URL}/qg`);
  });

  it("links the terminal to a code, then shows the game of the site", async () => {
    const game = new Game();
    const { call, calls } = site();
    const text = await page(game, "code=ab 12-cd", call);
    expect(game.link).toBe("AB12CD");
    expect(text).toContain("✔  Terminal lié au code AB12CD");
    expect(text).toContain("JOUR 2 · 10:10   Objectif : Nettoyer les panneaux solaires · 40 %");
    expect(text).toContain("Camp : panneaux dépliés · éoliennes freinées · groupe arrêté · veille : lab");
    expect(text).toContain("   mule     Mule QrX16            88 %   dehors   abîmé");
    expect(text).toContain("   drone1   Drone 1              100 %   au camp  en état");
    expect(text).toContain("      option 1  Continuer");
    expect(calls.map(({ code }) => code)).toEqual(["AB12CD", "AB12CD", "AB12CD"]);
  });

  it("asks for a code that is missing", async () => {
    const game = new Game();
    expect(await page(game, "code=", site().call)).toContain("Il manque le code");
    expect(game.link).toBeNull();
  });

  it("unlinks the terminal", async () => {
    const game = linked();
    expect(await page(game, "delier", site().call)).toContain("Terminal délié du site");
    expect(game.link).toBeNull();
  });

  it("proposes an order to the site with its fields", async () => {
    const { call, calls } = site();
    const text = await page(linked(), "ordre=choisir&crise=3&option=1&machine=mule", call);
    expect(calls[0]).toEqual({ code: "AB12CD", tool: "envoyer_ordre", args: { ordre: "choisir", machine: "mule", crise: 3, option: 1 } });
    expect(text).toContain("Ordre « Démarrer le groupe » proposé à Stéphane.");
  });

  it("tells when the order went without a message", async () => {
    const { call } = site({ envoyer_ordre: { ok: true, data: { status: "pending" } } });
    expect(await page(linked(), "ordre=demarrer_groupe", call)).toContain("Ordre transmis au site");
  });

  it("gives back the refusal of the game, wrapped in 80 columns", async () => {
    const refusal = "Liaison satellite coupée : antenne en veille. Rallumez l'antenne au pupitre du site avant d'envoyer un ordre depuis le QG.";
    const { call } = site({ envoyer_ordre: { ok: false, error: refusal } });
    const lines = (await page(linked(), "ordre=demarrer_groupe", call)).split("\n");
    expect(lines.some((line) => line.includes("▲  Liaison satellite coupée"))).toBe(true);
    expect(Math.max(...lines.map((line) => [...line].length))).toBeLessThanOrEqual(80);
  });

  it("asks for an order, and for a link before any order", async () => {
    expect(await page(linked(), "x=1", site().call)).toContain("Il manque -d ordre=… ou -d code=…");
    expect(await page(new Game(), "ordre=demarrer_groupe", site().call)).toContain("Liez d'abord le terminal");
    expect(await page(linked(), "ordre=voler", site().call)).toContain("Ordre « voler » inconnu. Ordres : replier_panneaux,");
  });

  it("says why the game of the site cannot be read", async () => {
    const { call } = site({ lire_etat_mission: { ok: false, error: "Aucun jeu MIRAGE n'est appairé à ce code" } });
    const text = await page(linked(), null, call);
    expect(text).toContain("Aucun jeu MIRAGE n'est appairé à ce code");
    expect(text).toContain("Pilotez depuis ce terminal");
  });

  it("reads what it can when a report fails", async () => {
    const { call } = site({ lister_alertes: { ok: false, error: "x" }, etat_robots: { ok: false, error: "x" } });
    const text = await page(linked(), null, call);
    expect(text).toContain("   aucune");
  });

  it("holds on when the day has no objective and nothing is on standby", async () => {
    const quiet = { ...MISSION, objective: null, standby: [], camp: { panelsFolded: true, turbinesBraked: false, generatorOn: true } };
    const { call } = site({ lire_etat_mission: { ok: true, data: quiet } });
    const text = await page(linked(), null, call);
    expect(text).toContain("Objectif : tenir jusqu'au soir");
    expect(text).toContain("Camp : panneaux repliés · éoliennes libres · groupe en marche\n");
  });

  it("fits in 80 columns and colours when asked", async () => {
    const lines = (await page(linked(), null, site().call)).split("\n");
    expect(Math.max(...lines.map((line) => [...line].length))).toBeLessThanOrEqual(80);
    expect(await page(linked(), "ordre=demarrer_groupe", site().call, true)).toContain("\u001b[");
  });
});

describe("wrap", () => {
  it("cuts a text at the words", () => {
    expect(wrap("un deux trois quatre", 9)).toEqual(["un deux", "trois", "quatre"]);
  });

  it("cuts a word longer than the line", () => {
    expect(wrap("abcdefghij k", 4)).toEqual(["abcd", "efgh", "ij k"]);
    expect(wrap("a  b", 4)).toEqual(["a b"]);
  });
});
