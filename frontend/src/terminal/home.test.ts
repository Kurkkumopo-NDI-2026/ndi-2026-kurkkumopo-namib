import { describe, expect, it } from "vitest";
import { Game } from "./game";
import { helpPage, homePage, welcome } from "./home";

const PLAIN = { url: "https://mirage.test", color: false };

describe("welcome", () => {
  it("names the game, tells what it is about in three lines and lists the commands", () => {
    const lines = welcome(PLAIN);
    expect(lines.join("\n")).toContain("MIRAGE");
    const pitch = lines.slice(lines.indexOf("", 2) + 1, lines.indexOf(" COMMANDES") - 1);
    expect(pitch).toHaveLength(3);
    expect(pitch[0]).toContain("Stéphane");
    expect(lines).toContain(" COMMANDES");
    expect(lines.some((line) => line.endsWith("curl -d commande=eco https://mirage.test/pupitre"))).toBe(true);
  });

  it("fits in 80 columns without HTML", () => {
    const lines = welcome(PLAIN);
    expect(Math.max(...lines.map((line) => [...line].length))).toBeLessThanOrEqual(80);
    expect(lines.join("\n")).not.toMatch(/<[a-z]/i);
  });

  it("colours the logo and the commands when asked", () => {
    expect(welcome({ ...PLAIN, color: true }).join("\n")).toContain("\u001b[1;38;5;215m");
  });
});

describe("homePage", () => {
  it("opens on the welcome, then the seat with its notice", () => {
    const lines = homePage(new Game(), PLAIN, { ok: true, text: "Bienvenue" });
    expect(lines.indexOf(" COMMANDES")).toBeLessThan(lines.findIndex((line) => line.includes("Bienvenue")));
  });
});

describe("helpPage", () => {
  it("lists every command by what it does, in 80 columns", () => {
    const lines = helpPage(PLAIN);
    expect(lines).toContain(" LIRE UN ÉCRAN");
    expect(lines.some((line) => line.endsWith("curl -d pilote=p https://mirage.test/drone"))).toBe(true);
    expect(Math.max(...lines.map((line) => [...line].length))).toBeLessThanOrEqual(80);
  });

  it("colours its titles and commands when asked", () => {
    expect(helpPage({ ...PLAIN, color: true }).join("\n")).toContain("\u001b[38;5;117mcurl");
  });
});
