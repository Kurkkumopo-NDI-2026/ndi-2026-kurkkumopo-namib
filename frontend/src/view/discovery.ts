import type { MissionState } from "../game/state";
import { newDiscoveries, recentDiscovery } from "../game/territory";
import { shout } from "./pages";

/** The note of the feed of the survey drone while a site it discovered is news. */
export function discoveryNote(mission: MissionState): readonly string[] {
  const found = recentDiscovery(mission);
  return found ? [`DECOUVERTE : ${shout(found.name)}`] : [];
}

/** What MIRA writes on the Minitel about the sites discovered from one frame to the next. */
export function discoveryLines(before: MissionState, after: MissionState): readonly string[] {
  return newDiscoveries(before, after).flatMap((site) => [`DECOUVERTE : ${shout(site.name)}.`, shout(site.line)]);
}
