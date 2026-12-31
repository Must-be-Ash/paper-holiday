// Serves the local scene host ($AGENCY_META/repos/agents/tools/scene-host; AGENCY_META
// defaults to ~/dev/meta) in front of an agent running in the aex sandbox, so scenes can
// be driven headlessly.
//   aex run agent --web -y --port 4791 > local/aexrun.log   (token is read from the log)
//   bun tools/sandbox-host.ts [--port 4792] [--agent 4791]
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const flag = (name: string, fallback: string) => {
  const at = process.argv.indexOf(name);
  return at === -1 ? fallback : process.argv[at + 1]!;
};
const log = readFileSync(join(import.meta.dir, "../local/aexrun.log"), "utf8");
const token = [...log.matchAll(/agentBearer=([0-9a-f]+)/g)].at(-1)?.[1];
if (!token) throw new Error("no run token in local/aexrun.log: start aex run with --web");
const upstream = `http://localhost:${flag("--agent", "4791")}`;
const meta = process.env.AGENCY_META || join(homedir(), "dev/meta");
const { serveSceneDemo } = await import(join(meta, "repos/agents/tools/scene-host/serve.ts"));
const agent = {
  fetch: (r: Request) => {
    const u = new URL(r.url);
    const headers = new Headers(r.headers);
    headers.set("authorization", `Bearer ${token}`);
    return fetch(upstream + u.pathname + u.search, { method: r.method, headers, body: r.body, duplex: "half" } as RequestInit);
  },
};
await serveSceneDemo(agent, Number(flag("--port", "4792")), { placeholder: "Message the sandboxed agent" });
