import { createServer } from "node:http";
import path from "node:path";
import { Server as SocketServer } from "socket.io";
import app from "./app";
import { logger } from "./lib/logger";
import { registerOperationHandlers } from "./lib/operations";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server = createServer(app);
const io = new SocketServer(server, {
  path: "/socket.io",
  cors: { origin: "*" },
});
const configuredDataDir = process.env["OPERATIONS_DATA_DIR"];
const dataDir = configuredDataDir
  ? path.resolve(configuredDataDir)
  : path.resolve(process.cwd(), ".blackout-protocol-data");
registerOperationHandlers(io, { dataDir });

server.listen(port, () => {
  logger.info({ port }, "Server listening");
});

server.on("error", (err) => {
  logger.error({ err, port }, "Error listening on port");
  process.exit(1);
});
