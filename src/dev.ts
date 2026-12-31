// Optional full scene host. Without it we run the standalone preview.
//   bun run dev                       scripted model, no key
//   OPENROUTER_API_KEY=… bun run dev  real models on OpenRouter
// Open http://localhost:4780 (--port to change).
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { serveApp } from "@5d-tech/scene-loop";
import { fakeModels, type FakeModels } from "@5d-tech/scene-loop/testing";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import { createApp } from "./app.ts";

const flag = (name: string) => {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
};

const options: Parameters<typeof serveApp>[1] = {
  manifestPath: join(import.meta.dir, "../agent/agent.json"),
};
/** A scripted model that plays every lane, slowly enough to watch the progress UI. */
const sys = (messages: { content?: unknown }[]) => String(messages[0]?.content ?? "");
const lastUser = (messages: { role: string; content?: unknown }[]) => String([...messages].reverse().find((m) => m.role === "user")?.content ?? "");
const script: FakeModels = {
  complete: async (_alias, messages) => {
    const s = sys(messages);
    await Bun.sleep(s.startsWith("You check") ? 600 : 1500);
    if (s.startsWith("You write the message inside"))
      return JSON.stringify({ options: ["Warm wishes from our cabin to yours.", "Here's to quiet nights and good company this year.", "Thinking of you this season, with love from all of us."] });
    if (s.startsWith("You check paper-cutout")) return JSON.stringify({ pass: true, sees: "(scripted) looks right", reason: "" });
    if (s.startsWith("You change the background")) return JSON.stringify({ ops: [{ op: "setBackground", paper: "plum" }], say: "A plum sky." });
    if (s.startsWith("You cut pieces")) {
      const deer = STARTER_BY_ID.get("reindeer")!;
      const u = lastUser(messages);
      // Re-cut parts: grow them a little and turn them gold, so the change shows.
      const piece = u.match(/^Here is a piece: (\{.*\})$/m)?.[1];
      const names = [...u.matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]!);
      if (piece && u.includes('"shapes": [{'))
        return JSON.stringify({ shapes: [{ d: "M120,60 L150,0 L180,60 Z", paper: "gold" }] });
      if (piece && u.includes('{"parts": {')) {
        const parts = Object.fromEntries(names.filter((n) => u.includes(`"${n}": [{`)).map((n) => [n, [{ d: "M120,60 L150,0 L180,60 Z", paper: "gold" }]]));
        return JSON.stringify({ parts });
      }
      const base = piece ? JSON.parse(piece) : deer;
      return JSON.stringify({ name: base.name ?? "Scripted piece", tags: ["scripted"], anchor: base.anchor, parts: base.parts.map((p: { name: string; shapes: { d: string; paper: string }[] }) => ({ ...p, shapes: p.shapes.map((x) => ({ ...x, paper: p.name === "body" ? "charcoal" : x.paper })) })) });
    }
    return "(A scripted model.) Snip snip.";
  },
};

const meta = process.env.AGENCY_META || join(homedir(), "dev/meta");
const host = [process.env.SCENE_HOST, join(meta, "repos/agents/tools/scene-host/serve.ts")].find(
  (path): path is string => Boolean(path) && existsSync(path as string),
);
const port = Number(flag("--port") ?? 4780);
if (process.argv.includes("--standalone") || !host) {
  const { preview } = await import("./preview.ts");
  await preview(port, script);
} else {
  if (!process.env.OPENROUTER_API_KEY) options.models = fakeModels(script);
  const agent = await serveApp(createApp({ stateFile: join(import.meta.dir, "../local/state.json") }), options);
  const { serveSceneDemo } = await import(host);
  await serveSceneDemo(agent, port, { placeholder: "Ask Paper Holiday" });
  console.log(`paper-holiday dev on http://localhost:${port} (${options.models ? "scripted model" : "OpenRouter"})`);
}
