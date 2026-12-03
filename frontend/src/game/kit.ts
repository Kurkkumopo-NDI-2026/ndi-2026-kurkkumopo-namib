import { draw } from "./random";
import { KIT_ITEMS, type KitItem, type MissionState, type Resources } from "./state";

/** Minute of the morning MIRA checks the kit, before the sortie of the day. */
export const KIT_CHECK_MINUTE = 6 * 60;
/** Chance that one item of the kit is faulty on a morning. */
export const KIT_FAULT_CHANCE = 0.5;
/** A faulty item is found from 10 to 59 % charged or filled. */
const LOWEST_LEVEL = 10;
const LEVEL_SPREAD = 50;
/** Mission minutes the sortie waits while an item is fixed: no work gets done meanwhile. */
export const KIT_FIX_MINUTES = 30;
/** Pace of the work of the day when the sortie leaves with a faulty item. */
export const KIT_LEFT_PACE = 0.75;

/** How a faulty item is named on the alert, and what the camp spends to fix it. */
interface ItemFix {
  readonly title: (level: number) => string;
  readonly store: keyof Resources;
  readonly amount: number;
}

const ITEMS: Readonly<Record<KitItem, ItemFix>> = {
  water: { title: (level) => `EAU : GOURDES A ${level} %`, store: "water", amount: 1 },
  radio: { title: (level) => `RADIO : BATTERIE A ${level} %`, store: "energy", amount: 0.5 },
  phone: { title: (level) => `TELEPHONE SAT : BATTERIE A ${level} %`, store: "energy", amount: 0.5 },
  beacon: { title: (level) => `BALISE : PILE A ${level} %`, store: "energy", amount: 0.2 },
  connectors: { title: () => "CONNECTIQUE : CABLE DE CHARGE INADAPTE", store: "parts", amount: 1 },
};

/**
 * MIRA checks every item of the kit and records it. One draw tells whether an item is faulty and
 * which one, a second one how charged it is: both are taken every morning, faulty or not.
 */
export function checkKit(state: MissionState): MissionState {
  const fault = draw(state.seed);
  const level = draw(fault.seed);
  // Below the chance of a fault, the same draw picks the item, each one as likely.
  const share = fault.value / KIT_FAULT_CHANCE;
  const faulty = share < 1 ? KIT_ITEMS[Math.floor(share * KIT_ITEMS.length)] : null;
  const kit = {
    day: state.day,
    checked: KIT_ITEMS,
    faulty,
    level: faulty ? LOWEST_LEVEL + Math.floor(level.value * LEVEL_SPREAD) : 100,
    fixed: false,
    leavesAt: state.minute,
  };
  return { ...state, seed: level.seed, kit };
}

/** The alert of the check, named after the faulty item. */
export function kitTitle({ kit }: MissionState): string {
  return kit.faulty ? ITEMS[kit.faulty].title(kit.level) : "PAQUETAGE INCOMPLET";
}

/** The check of the day in one line, for the screens and MIRA, and whether an item still needs fixing. */
export function kitReport(state: MissionState): { readonly text: string; readonly faulty: boolean } {
  const { kit } = state;
  if (kit.day !== state.day) {
    return { text: "Paquetage : contrôle au lever du jour", faulty: false };
  }
  if (kit.faulty && !kit.fixed) {
    return { text: `Paquetage : ${kitTitle(state)}`, faulty: true };
  }
  return { text: `Paquetage vérifié : ${kit.checked.length} / ${kit.checked.length}`, faulty: false };
}

/** Fixes the faulty item from the stores, and the sortie leaves later. Without what it takes, nothing changes. */
export function fixKit(state: MissionState): MissionState {
  const { kit, resources } = state;
  if (!kit.faulty) {
    return state;
  }
  const { store, amount } = ITEMS[kit.faulty];
  if (resources[store] < amount) {
    return state;
  }
  return {
    ...state,
    resources: { ...resources, [store]: resources[store] - amount },
    kit: { ...kit, fixed: true, leavesAt: state.minute + KIT_FIX_MINUTES },
  };
}

/** Share of the usual pace the work of the day goes at, as the kit of its sortie stands. */
export function workPace({ kit, day, minute }: MissionState): number {
  if (kit.day !== day || !kit.faulty) {
    return 1;
  }
  if (!kit.fixed) {
    return KIT_LEFT_PACE;
  }
  return minute < kit.leavesAt ? 0 : 1;
}
