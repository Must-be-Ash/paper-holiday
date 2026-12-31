// Plays a person sending photos with words in the chat of the sandboxed agent
// (aex run with local/aexrun.log). Uses an existing scene session when given
// --session, so the scene sees it; prints the reply. Does not wait for work.
//   bun tools/attach-photos.ts "words" photo1 [photo2 …]
// FIRST="an ask" goes before the photos, in its own message.
// THEN="a follow-up" waits for the cuts to finish, then sends it in the same chat.
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { AgentClient, formatFileReference } from "portal-protocol/v1";

const [words, ...photos] = process.argv.slice(2);
const log = readFileSync(process.env.AEX_LOG ?? join(import.meta.dir, "../local/aexrun.log"), "utf8");
const token = [...log.matchAll(/agentBearer=([0-9a-f]+)/g)].at(-1)?.[1];
const session = await new AgentClient({ baseUrl: `http://localhost:${process.env.AGENT_PORT ?? 4791}`, bearerToken: token }).createSession();
const blocks: { type: "text"; text: string } | { type: "resource"; uri: string; mimeType: string }[] = [];
for (const p of photos) {
  const mimeType = p.endsWith(".png") ? "image/png" : "image/jpeg";
  const { file } = await session.uploadFile(new Uint8Array(readFileSync(p)), { name: basename(p), mimeType });
  (blocks as unknown[]).push({ type: "resource", uri: formatFileReference(file.path, file.sha256), mimeType });
}
const said: string[] = [];
session.onEvent((e) => {
  const p = e.payload as { type: string; content?: { type: string; text?: string }[] };
  if (p.type === "messageEnd") said.push((p.content ?? []).map((b) => b.text ?? "").join(""));
});
// FIRST="an ask" is sent on its own before the photos (the ask, then "here is my photo").
if (process.env.FIRST) {
  await session.promptAndWait([{ type: "text", text: process.env.FIRST }]);
  console.log(said.join("\n"), "\n---");
  said.length = 0;
}
await session.promptAndWait([{ type: "text", text: words! }, ...(blocks as never[])]);
console.log(said.join("\n"));
if (process.env.THEN) {
  const logNow = readFileSync(process.env.AEX_LOG ?? join(import.meta.dir, "../local/aexrun.log"), "utf8");
  const sid = [...logNow.matchAll(/New session ([0-9a-f-]+)/g)].at(-1)?.[1];
  const file = `${process.env.HOME}/.aex/sessions/${sid}/state-root/project.json`;
  const busy = () => {
    try {
      const s = JSON.parse(readFileSync(file, "utf8"));
      return s.jobs.some((j: { status: string }) => j.status === "cutting" || j.status === "checking") || ["reading", "cutting"].includes(s.cast?.status);
    } catch {
      return true;
    }
  };
  await Bun.sleep(20000);
  for (let i = 0; i < 90 && busy(); i++) await Bun.sleep(8000);
  await Bun.sleep(30000);
  for (let i = 0; i < 30 && busy(); i++) await Bun.sleep(8000);
  readFileSync(file);
  const { copyFileSync } = await import("node:fs");
  copyFileSync(file, join(import.meta.dir, "../local/before-then.json"));
  said.length = 0;
  // THEN_PHOTOS="a.png,b.jpg" attaches pictures to the follow-up.
  const extra: unknown[] = [];
  for (const p of (process.env.THEN_PHOTOS ?? "").split(",").filter(Boolean)) {
    const mimeType = p.endsWith(".png") ? "image/png" : "image/jpeg";
    const { file } = await session.uploadFile(new Uint8Array(readFileSync(p)), { name: basename(p), mimeType });
    extra.push({ type: "resource", uri: formatFileReference(file.path, file.sha256), mimeType });
  }
  await session.promptAndWait([{ type: "text", text: process.env.THEN }, ...(extra as never[])]);
  console.log("---", said.join("\n"));
}
process.exit(0);
