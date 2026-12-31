// Plays a person attaching a photo in the chat: uploads it to a new session of
// the sandboxed agent and sends a prompt with it, then waits for the reader.
//   bun tools/attach-photo.ts <photo> ["put us in it"]
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { AgentClient, formatFileReference } from "portal-protocol/v1";

const [photo, text = "Put us in it"] = process.argv.slice(2);
if (!photo) throw new Error("usage: bun tools/attach-photo.ts <photo> [text]");
const log = readFileSync(join(import.meta.dir, "../local/aexrun.log"), "utf8");
const token = [...log.matchAll(/agentBearer=([0-9a-f]+)/g)].at(-1)?.[1];
const sid = [...log.matchAll(/New session ([0-9a-f-]+)/g)].at(-1)?.[1];
const stateFile = `${process.env.HOME}/.aex/sessions/${sid}/state-root/project.json`;
const mimeType = photo.endsWith(".png") ? "image/png" : "image/jpeg";

const client = new AgentClient({ baseUrl: "http://localhost:4791", bearerToken: token });
const session = await client.createSession();
const { file } = await session.uploadFile(new Uint8Array(readFileSync(photo)), { name: basename(photo), mimeType });
await session.promptAndWait([
  { type: "text", text },
  { type: "resource", uri: formatFileReference(file.path, file.sha256), mimeType },
]);
// The reader runs as a task of this session: stay until it's done.
const started = Date.now();
for (;;) {
  await Bun.sleep(1000);
  const cast = JSON.parse(readFileSync(stateFile, "utf8")).cast;
  if (cast && cast.status !== "reading") {
    console.log(JSON.stringify({ photo: basename(photo), seconds: Math.round((Date.now() - started) / 1000), ...cast }));
    break;
  }
  if (Date.now() - started > 120_000) throw new Error("the reader took too long");
}
process.exit(0);
