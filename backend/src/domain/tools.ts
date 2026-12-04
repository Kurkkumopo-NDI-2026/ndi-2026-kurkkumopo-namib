import { z } from "zod";

/** Devices of the camp, as the game names them. Each one can be put on standby. */
export const DEVICE_IDS = ["climate", "antenna", "monitors", "droneCharger", "robotCharger", "lab"] as const;
/** Machines the explorer commands from the cockpit. */
export const MACHINE_IDS = ["mule", "scout", "drone1", "drone2"] as const;

/** Orders of `envoyer_ordre`. The ones in MACHINE_ORDERS name a machine, `choisir` names a crisis. */
export const ORDERS = [
  "replier_panneaux",
  "deplier_panneaux",
  "freiner_eoliennes",
  "liberer_eoliennes",
  "demarrer_groupe",
  "arreter_groupe",
  "deployer",
  "rappeler",
  "reparer",
  "choisir",
] as const;
const MACHINE_ORDERS: readonly string[] = ["deployer", "rappeler", "reparer"];

/** A read tool only looks at the mission; an action is an order Stéphane validates in the game. */
export type ToolKind = "read" | "action";

export interface ToolDefinition {
  readonly name: string;
  readonly title: string;
  /** In French: this is what the models and the jury read. */
  readonly description: string;
  readonly kind: ToolKind;
  readonly input: z.ZodObject;
}

const noArgs = z.object({}).strict();

const orderFields = {
  ordre: z.enum(ORDERS).describe("L'ordre à donner au camp."),
  machine: z
    .enum(MACHINE_IDS)
    .optional()
    .describe("Robot visé, obligatoire pour deployer, rappeler et reparer : mule, scout, drone1 ou drone2."),
  crise: z.number().int().min(1).optional().describe("Numéro de la crise ouverte, obligatoire pour choisir."),
  option: z
    .number()
    .int()
    .min(0)
    .max(2)
    .optional()
    .describe("Option retenue pour la crise, comptée à partir de 0, obligatoire pour choisir."),
};

const standbyFields = {
  appareil: z
    .enum(DEVICE_IDS)
    .describe(
      "Appareil visé : climate (climatisation), antenna (antenne), monitors (mur d'écrans), " +
        "droneCharger (recharge drones), robotCharger (recharge robots) ou lab (labo).",
    ),
  veille: z.boolean().describe("true pour mettre en veille, false pour remettre en marche."),
};

interface OrderArgs {
  readonly ordre: (typeof ORDERS)[number];
  readonly machine?: string;
  readonly crise?: number;
  readonly option?: number;
}

/** The fields an order of `envoyer_ordre` needs, and only those. */
function checkOrder(args: OrderArgs, ctx: z.RefinementCtx): void {
  const needsMachine = MACHINE_ORDERS.includes(args.ordre);
  if (needsMachine !== (args.machine !== undefined)) {
    ctx.addIssue({ code: "custom", path: ["machine"], message: "machine va avec deployer, rappeler et reparer, et seulement eux" });
  }
  const choosing = args.ordre === "choisir";
  if (choosing !== (args.crise !== undefined) || choosing !== (args.option !== undefined)) {
    ctx.addIssue({ code: "custom", path: ["crise"], message: "crise et option vont avec choisir, et seulement lui" });
  }
}

const orderInput = z.object(orderFields).strict().superRefine(checkOrder);

const standbyInput = z.object(standbyFields).strict();

/** An order of `envoyer_ordre`, or a device and a position of `basculer_veille`, never both. */
const projectInput = z
  .object({
    ...orderFields,
    ordre: orderFields.ordre.optional(),
    appareil: standbyFields.appareil.optional(),
    veille: standbyFields.veille.optional(),
  })
  .strict()
  .superRefine(({ appareil, veille, ...order }, ctx) => {
    if (appareil !== undefined || veille !== undefined) {
      const paired = appareil !== undefined && veille !== undefined;
      const alone = paired && Object.values(order).every((field) => field === undefined);
      if (!alone) {
        ctx.addIssue({ code: "custom", path: ["appareil"], message: "appareil et veille vont ensemble, sans ordre" });
      }
      return;
    }
    if (order.ordre === undefined) {
      ctx.addIssue({ code: "custom", path: ["ordre"], message: "il faut un ordre, ou un appareil et veille" });
      return;
    }
    checkOrder({ ...order, ordre: order.ordre }, ctx);
  });

/** The read tool that projects an order: the game computes it, MIRA and the QG read it, nothing is proposed. */
export const PROJECT_TOOL = "projeter";

/** The one set of tools of MIRAGE, served over MCP to the QG; MIRA gets the actions and the projection. */
export const TOOLS: readonly ToolDefinition[] = [
  {
    name: "lire_etat_mission",
    title: "Lire l'état de la mission",
    description:
      "Donne l'état du camp de Stéphane dans le Namib : jour et heure du raid, énergie, eau, carburant, " +
      "pièces, hydratation et température de Stéphane, position des panneaux, des éoliennes et du groupe, " +
      "appareils en veille et objectif du jour.",
    kind: "read",
    input: noArgs,
  },
  {
    name: "lister_alertes",
    title: "Lister les alertes",
    description:
      "Liste les crises ouvertes (tempête de sable, kit incomplet, serpent) avec leurs options et les " +
      "secondes restantes pour décider, puis les alertes annoncées avec leur heure et leur probabilité.",
    kind: "read",
    input: noArgs,
  },
  {
    name: "etat_robots",
    title: "État des robots",
    description:
      "Donne pour chaque robot (mule, éclaireur, drones) sa batterie, son état (ok, dégradé, en panne), " +
      "s'il est déployé ou au camp, et sa surchauffe.",
    kind: "read",
    input: noArgs,
  },
  {
    name: "lire_vigilance",
    title: "Lire la vigilance",
    description:
      "Donne le bilan de vigilance de Stéphane : score de 0 à 100, niveau (vigilant, fatigué, sans réaction), " +
      "temps de réaction aux dernières crises, inactivité, hydratation, température, et si MIRA a pris la main.",
    kind: "read",
    input: noArgs,
  },
  {
    name: "envoyer_ordre",
    title: "Envoyer un ordre",
    description:
      "Propose un ordre au camp : replier ou déplier les panneaux, freiner ou libérer les éoliennes, démarrer " +
      "ou arrêter le groupe électrogène, déployer, rappeler ou réparer un robot, ou choisir une option d'une " +
      "crise. Stéphane valide ou refuse l'ordre dans le jeu. Depuis le QG, l'ordre part avec du retard et " +
      "seulement pendant une fenêtre satellite.",
    kind: "action",
    input: orderInput,
  },
  {
    name: "basculer_veille",
    title: "Basculer la veille",
    description:
      "Propose de mettre un appareil du camp en veille pour économiser l'énergie, ou de le remettre en marche. " +
      "Stéphane valide ou refuse dans le jeu. Depuis le QG, seulement pendant une fenêtre satellite.",
    kind: "action",
    input: standbyInput,
  },
  {
    name: PROJECT_TOOL,
    title: "Projeter un ordre",
    description:
      "Calcule avec les règles du jeu ce qu'un ordre changerait d'ici ce soir, sans le donner : énergie au " +
      "crépuscule et point bas, délestage, objectif du jour, machines et risques, avec et sans l'ordre, et si " +
      "une tempête annoncée vient. Prend les arguments d'envoyer_ordre, ou ceux de basculer_veille.",
    kind: "read",
    input: projectInput,
  },
];

/** A tool of TOOLS by name, or undefined. */
export function findTool(name: string): ToolDefinition | undefined {
  return TOOLS.find((tool) => tool.name === name);
}

/** A function of the OpenAI `tools` parameter of `chat/completions`. */
export interface FunctionTool {
  readonly type: "function";
  readonly function: { readonly name: string; readonly description: string; readonly parameters: object };
}

/** The tools in the OpenAI `tools` format, their parameters drawn from the same zod schemas as MCP. */
export function functionTools(tools: readonly ToolDefinition[]): FunctionTool[] {
  return tools.map((tool) => {
    const parameters: Record<string, unknown> = z.toJSONSchema(tool.input, { io: "input" });
    // The dialect line means nothing to the model, and some providers refuse it.
    delete parameters.$schema;
    return { type: "function", function: { name: tool.name, description: tool.description, parameters } };
  });
}
