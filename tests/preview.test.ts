import { expect, test } from "bun:test";
import { preview } from "../src/preview.ts";

test("local preview serves the editor and restricts edits to its own origin", async () => {
  const server = await preview(0, { complete: () => "unused" });
  try {
    const { origin } = server.url;
    const page = await (await fetch(server.url)).text();
    expect(page).toContain("window.kit =");
    const send = (source: string, name: string, args = {}) => fetch(origin + "/event", {
      method: "POST", headers: { origin: source, "content-type": "application/json" },
      body: JSON.stringify({ name, args }),
    });
    const edit = { ops: [{ op: "transform", id: "reindeer", x: 420 }] };
    expect((await send("https://example.org", "edit", edit)).status).toBe(403);
    const state = () => fetch(origin + "/state").then(r => r.json());
    expect(await state()).toMatchObject({ views: { history: { canUndo: false } } });
    expect(await (await send(origin, "edit", edit)).json()).toMatchObject({ result: { ok: true } });
    expect(await state()).toMatchObject({ views: { history: { canUndo: true } } });
    expect(await (await send(origin, "undo")).json()).toMatchObject({
      views: { history: { canUndo: false, canRedo: true } },
    });
  } finally {
    server.stop(true);
  }
});
