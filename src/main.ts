// Paper Holiday's entry point (agent.json: `bun dist/agent.js`).
import { serveApp } from "@5d-tech/scene-loop";
import { join } from "node:path";
import { createApp } from "./app.ts";

const root = process.env.STATE_ROOT?.trim();
const files = (process.env.FILES_ROOT ?? process.env.ARTIFACTS_ROOT)?.trim();
const agent = await serveApp(createApp({ ...(root ? { stateFile: join(root, "project.json") } : {}), ...(files ? { filesRoot: files } : {}) }), {
  // From agent/dist/agent.js the manifest is one folder up.
  manifestPath: new URL("../agent.json", import.meta.url).pathname,
});
const server = Bun.serve({
  hostname: process.env.HOST,
  port: Number(process.env.PORT ?? 8080),
  fetch: agent.fetch,
  idleTimeout: 255,
});
console.log(`paper-holiday on ${server.hostname}:${server.port}`);
