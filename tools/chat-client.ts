// Plays a chat-only person: sends each prompt to a new session of the
// sandboxed agent (no scene), prints what the agent says, and waits for
// background work (cuts, exports) to finish before the next prompt.
//   bun tools/chat-client.ts "first message" "second message" …
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AgentClient } from "portal-protocol/v1";

const log = readFileSync(join(import.meta.dir, "../local/aexrun.log"), "utf8");
const token = [...log.matchAll(/agentBearer=([0-9a-f]+)/g)].at(-1)?.[1];
const sid = [...log.matchAll(/New session ([0-9a-f-]+)/g)].at(-1)?.[1];
const stateFile = `${process.env.HOME}/.aex/sessions/${sid}/state-root/project.json`;
const state = () => JSON.parse(readFileSync(stateFile, "utf8"));
const client = new AgentClient({ baseUrl: "http://localhost:4791", bearerToken: token });
const session = await client.createSession();
const said: string[] = [];
session.onEvent((event) => {
  const p = event.payload;
  if (p.type === "messageEnd")
    said.push(p.content.map((b) => (b.type === "text" ? b.text : b.type === "resource" ? `[${b.uri}]` : "")).join(""));
});
const busy = () => {
  try {
    const s = state();
    return s.jobs.some((j: { status: string }) => j.status === "cutting" || j.status === "checking");
  } catch {
    return false;
  }
};
for (const prompt of process.argv.slice(2)) {
  console.log(`\n> ${prompt}`);
  const before = said.length;
  const outcome = await session.promptAndWait(prompt);
  const started = Date.now();
  while (busy() && Date.now() - started < 300_000) await Bun.sleep(2000);
  await Bun.sleep(8000); // let a posted export arrive
  void outcome;
  for (const s of said.slice(before)) console.log(`< ${s}`);
}
process.exit(0);
