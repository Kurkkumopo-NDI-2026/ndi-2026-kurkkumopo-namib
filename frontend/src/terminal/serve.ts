import { terminalServer } from "./server";

const DEFAULT_PORT = 3000;

terminalServer().listen(Number(process.env.PORT ?? DEFAULT_PORT));
