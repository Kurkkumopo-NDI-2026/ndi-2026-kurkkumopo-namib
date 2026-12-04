/** A snapshot of the mission as the game sends it to MIRA, for the tests. */
export const SNAPSHOT = {
  day: 2,
  minute: 610,
  outcome: "running",
  resources: { energy: 5.2, water: 9, fuel: 7, parts: 2 },
  explorer: { hydration: 64, temperature: 37.8 },
  vigilance: { score: 72, level: "alert" },
  camp: { panelsFolded: false, turbinesBraked: false, turbinesBroken: false, generatorOn: false, panelsSanded: true },
  standby: ["lab"],
  machines: [
    { id: "mule", battery: 80, status: "ok", deployed: false },
    { id: "drone1", battery: 35, status: "degraded", deployed: true },
  ],
  crises: [{ id: 3, title: "Tempête de sable", options: ["Replier les panneaux", "Attendre"], secondsLeft: 21 }],
  objective: "Nettoyer les panneaux solaires",
};
