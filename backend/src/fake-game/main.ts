import { connectFakeGame } from "./client.js";

/** Runs a fake game tab by hand: `npm run fake-game -- [ws://host:port/api/link]`. */
const DEFAULT_URL = "ws://localhost:8080/api/link";

const url = process.argv[2] ?? DEFAULT_URL;
const socket = connectFakeGame(url, (code) => {
  console.log(`Faux onglet de jeu relié à ${url}`);
  console.log(`Code d'appairage : ${code}`);
});
socket.addEventListener("close", () => {
  console.log("Liaison fermée.");
  process.exitCode = 1;
});
