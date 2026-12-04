import { mcpCaller, noHeadquarters } from "./headquarters";
import { terminalServer } from "./server";

const DEFAULT_PORT = 3000;
const backend = process.env.BACKEND_URL;

terminalServer({ headquarters: backend ? mcpCaller(backend) : noHeadquarters }).listen(Number(process.env.PORT ?? DEFAULT_PORT));
