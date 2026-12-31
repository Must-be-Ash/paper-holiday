import { expect, test } from "bun:test";
import { serveApp } from "@5d-tech/scene-loop";
import { fakeModels } from "@5d-tech/scene-loop/testing";
import { openScene, serveFetch } from "axe-kit/testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/app.ts";
import { starterCard } from "../src/doc/starter-card.ts";

test("over the wire: the opening makes no model call, and a new chat rebuilds the same picture", async () => {
  let calls = 0;
  const stateFile = join(mkdtempSync(join(tmpdir(), "ph-wire-")), "project.json");
  const agent = await serveApp(createApp({ stateFile }), {
    manifestPath: join(import.meta.dir, "../agent/agent.json"),
    models: fakeModels({ complete: () => (calls++, "OK.") }),
  });
  const server = await serveFetch(agent.fetch);
  try {
    const a = await openScene(server.url);
    await a.ready();
    await a.waitFor(() => a.slot("project") !== undefined, "the project view");
    expect((a.slot("project") as { pieces: unknown[] }).pieces.length).toBe(starterCard().pieces.length);
    expect(calls).toBe(0);
    // An edit over the wire, then a fresh chat: the same picture.
    await a.call("edit", { ops: [{ op: "transform", id: "reindeer", x: 420 }, { op: "setStyle", style: "gouache" }] });
    await a.waitFor(() => (a.slot("project") as { style: string }).style === "gouache", "the edit");
    const before = JSON.stringify(a.slot("project"));
    await a.close();
    const b = await openScene(server.url);
    await b.ready();
    await b.waitFor(() => b.slot("project") !== undefined, "the project view again");
    expect(JSON.stringify(b.slot("project"))).toBe(before);
    expect(calls).toBe(0);
    await b.close();
  } finally {
    await server.close();
  }
}, 30000);
