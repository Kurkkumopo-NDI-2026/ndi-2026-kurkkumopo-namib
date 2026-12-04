import type { MachineStatus } from "../game/state";
import type { Game } from "./game";
import type { Args, CallTool, Outcome } from "./headquarters";
import { type PageContext, paint } from "./pages";

interface MissionReport {
  readonly day: number;
  readonly time: string;
  readonly resources: { readonly energy: number; readonly water: number; readonly fuel: number; readonly parts: number };
  readonly explorer: { readonly hydration: number; readonly temperature: number };
  readonly camp: { readonly panelsFolded: boolean; readonly turbinesBraked: boolean; readonly generatorOn: boolean };
  readonly standby: readonly string[];
  readonly objective?: { readonly label: string; readonly progress: number } | null;
}

interface AlertsReport {
  readonly crises: readonly {
    readonly id: number;
    readonly title: string;
    readonly secondsLeft: number;
    readonly options: readonly { readonly label: string }[];
  }[];
}

interface RobotsReport {
  readonly machines: readonly {
    readonly id: string;
    readonly label: string;
    readonly battery: number;
    readonly status: MachineStatus;
    readonly deployed: boolean;
  }[];
}

interface Reports {
  readonly mission: MissionReport;
  readonly alerts: AlertsReport;
  readonly robots: RobotsReport;
}

type Notice = { readonly ok: boolean; readonly text: string } | null;

const WIDTH = 80;
const RULE = "─".repeat(WIDTH);
const LABEL = 9;
const SWITCHES = ["replier_panneaux", "deplier_panneaux", "freiner_eoliennes", "liberer_eoliennes", "demarrer_groupe", "arreter_groupe"];
const ORDERS = [...SWITCHES, "deployer", "rappeler", "reparer", "choisir"];
const NUMBERS = ["crise", "option"];
const WORDS = ["ordre", "machine"];
const STATUS: Readonly<Record<MachineStatus, string>> = { ok: "en état", degraded: "abîmé", down: "en panne" };

export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  const words = text.split(" ").flatMap((word) => word.match(new RegExp(`.{1,${width}}`, "gu")) ?? []);
  for (const word of words) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= width) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines;
}

function orderArgs(form: URLSearchParams): Args {
  const words = WORDS.flatMap((key) => (form.has(key) ? [[key, String(form.get(key))]] : []));
  const numbers = NUMBERS.flatMap((key) => (form.has(key) ? [[key, Number(form.get(key))]] : []));
  return Object.fromEntries([...words, ...numbers]);
}

function said(outcome: Outcome): Notice {
  if (!outcome.ok) {
    return { ok: false, text: outcome.error };
  }
  const { message } = outcome.data as { readonly message?: string };
  return { ok: true, text: message ?? "Ordre transmis au site" };
}

async function act(game: Game, form: URLSearchParams, call: CallTool): Promise<Notice> {
  if (form.has("code")) {
    const code = String(form.get("code")).toUpperCase().replace(/[^A-Z0-9]/g, "");
    game.link = code === "" ? null : code;
    return code === "" ? { ok: false, text: "Il manque le code : -d code=…" } : { ok: true, text: `Terminal lié au code ${code}` };
  }
  if (form.has("delier")) {
    game.link = null;
    return { ok: true, text: "Terminal délié du site" };
  }
  if (!form.get("ordre")) {
    return { ok: false, text: "Il manque -d ordre=… ou -d code=…" };
  }
  const order = String(form.get("ordre"));
  if (!ORDERS.includes(order)) {
    return { ok: false, text: `Ordre « ${order} » inconnu. Ordres : ${ORDERS.join(", ")}.` };
  }
  if (game.link === null) {
    return { ok: false, text: "Liez d'abord le terminal : -d code=…" };
  }
  return said(await call(game.link, "envoyer_ordre", orderArgs(form)));
}

async function read(code: string, call: CallTool): Promise<Reports | string> {
  const [mission, alerts, robots] = await Promise.all(
    ["lire_etat_mission", "lister_alertes", "etat_robots"].map((tool) => call(code, tool, {})),
  );
  if (!mission.ok) {
    return mission.error;
  }
  return {
    mission: mission.data as MissionReport,
    alerts: (alerts.ok ? alerts.data : { crises: [] }) as AlertsReport,
    robots: (robots.ok ? robots.data : { machines: [] }) as RobotsReport,
  };
}

function guide(url: string): string[] {
  return [
    " Pilotez depuis ce terminal la partie ouverte dans un navigateur :",
    `   1. Ouvrez ${url} dans un navigateur et lancez la partie.`,
    "   2. Échap : le menu affiche « Liaison QG : code XXXXXX ».",
    "      Ou demandez « code » à MIRA sur le Minitel du site.",
    `   3. curl -d code=XXXXXX ${url}/qg`,
    " Chaque ordre envoyé d'ici apparaît alors sur le site : Stéphane l'accepte",
    " avec O ou le refuse avec N, et son effet se lit ici et sur le site.",
  ];
}

function camp(mission: MissionReport): string {
  const { panelsFolded, turbinesBraked, generatorOn } = mission.camp;
  const parts = [
    panelsFolded ? "panneaux repliés" : "panneaux dépliés",
    turbinesBraked ? "éoliennes freinées" : "éoliennes libres",
    generatorOn ? "groupe en marche" : "groupe arrêté",
  ];
  return [...parts, ...(mission.standby.length > 0 ? [`veille : ${mission.standby.join(" ")}`] : [])].join(" · ");
}

function report(reports: Reports, color: boolean): string[] {
  const ink = paint(color);
  const { mission, alerts, robots } = reports;
  const { energy, water, fuel, parts } = mission.resources;
  const objective = mission.objective ? `${mission.objective.label} · ${Math.round(mission.objective.progress * 100)} %` : "tenir jusqu'au soir";
  const machines = robots.machines.map(
    ({ id, label, battery, status, deployed }) =>
      `   ${id.padEnd(9)}${label.padEnd(20)}${`${battery} %`.padStart(6)}   ${(deployed ? "dehors" : "au camp").padEnd(9)}${STATUS[status]}`,
  );
  const crises = alerts.crises.flatMap(({ id, title, secondsLeft, options }) => [
    `   ${ink.strong(`${id}`)}  ${title} · ${secondsLeft} s pour choisir`,
    ...options.map(({ label }, option) => `      option ${option}  ${label}`),
  ]);
  return [
    ` ${ink.strong(`JOUR ${mission.day} · ${mission.time}`)}   Objectif : ${objective}`,
    ` Énergie ${energy} kWh   Eau ${water} L   Carburant ${fuel} L   Pièces ${parts}`,
    ` Stéphane : hydratation ${mission.explorer.hydration} %, ${mission.explorer.temperature} °C`,
    ` Camp : ${camp(mission)}`,
    "",
    ` ${ink.strong("ROBOTS")}`,
    ...machines,
    "",
    ` ${ink.strong("CRISES")}`,
    ...(crises.length > 0 ? crises : ["   aucune"]),
  ];
}

function commands(url: string, color: boolean): string[] {
  const ink = paint(color);
  const rows: readonly (readonly [string, string])[] = [
    ["Lier", `curl -d code=<code> ${url}/qg`],
    ["Ordre", `curl -d ordre=demarrer_groupe ${url}/qg`],
    ["", SWITCHES.slice(0, 3).join(" ")],
    ["", SWITCHES.slice(3).join(" ")],
    ["Robot", `curl -d "ordre=deployer&machine=mule" ${url}/qg`],
    ["", "deployer rappeler reparer · mule scout drone1 drone2"],
    ["Crise", `curl -d "ordre=choisir&crise=1&option=0" ${url}/qg`],
    ["Délier", `curl -d delier ${url}/qg`],
    ["Poste", `curl ${url}`],
    ["Aide", `curl ${url}/aide`],
  ];
  return rows.map(([label, text]) => `   ${label.padEnd(LABEL)}${label === "" ? ink.dim(text) : ink.command(text)}`);
}

function noticeLines(notice: Notice, color: boolean): string[] {
  if (!notice) {
    return [];
  }
  const ink = paint(color);
  const mark = notice.ok ? ink.good(" ✔ ") : ink.bad(" ▲ ");
  return wrap(notice.text, WIDTH - 5).map((line, rank) => ` ${rank === 0 ? mark : "   "} ${line}`);
}

export async function headquartersPage(
  game: Game,
  method: string,
  form: URLSearchParams,
  context: PageContext,
  call: CallTool,
): Promise<string[]> {
  const ink = paint(context.color);
  const notice = method === "POST" ? await act(game, form, call) : null;
  const linked = game.link === null ? null : await read(game.link, call);
  const title = ` ${ink.key(" LIAISON QG ")} ${ink.strong("la partie ouverte sur le site, en direct")}`;
  const code = game.link === null ? "" : `   code ${game.link}`;
  const body = linked === null ? guide(context.url) : typeof linked === "string" ? [...noticeLines({ ok: false, text: linked }, context.color), "", ...guide(context.url)] : report(linked, context.color);
  return ["", `${title}${code}`, ink.dim(RULE), ...body, ink.dim(RULE), ...noticeLines(notice, context.color), ...commands(context.url, context.color), ""];
}
