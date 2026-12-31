// Local-only bridge between the real editor and one in-memory scripted session.
// No model credentials, file uploads, or private scene host are needed.
import { testApp, type FakeModels } from "@5d-tech/scene-loop/testing";
import { createApp } from "./app.ts";
import html from "../scene/dist/index.html" with { type: "text" };

export async function preview(port: number, models: FakeModels) {
  const app = await testApp(createApp(), { models });
  const browser = await Bun.file(new URL("./preview-client.js", import.meta.url)).text();
  const page = String(html).replace("<head>", () => `<head><script>${browser}</script>`);
  const views = ["project", "history", "pins", "jobs", "cast", "suggestions", "tidying", "selected"];
  const snapshot = () => ({
    views: Object.fromEntries(views.map(name => [name, app.view(name)])),
    families: { asset: Object.fromEntries(app.family("asset")), version: Object.fromEntries(app.family("version")) },
  });
  const server = Bun.serve({
    hostname: "127.0.0.1", port, development: false, maxRequestBodySize: 1024 * 1024,
    async fetch(request, server) {
      const { pathname, host } = new URL(request.url);
      const expected = `127.0.0.1:${server.port}`;
      if (host !== expected) return new Response("Invalid host", { status: 403 });
      if (request.method === "GET" && pathname === "/")
        return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8", "X-Frame-Options": "DENY" } });
      if (request.method === "GET" && pathname === "/favicon.ico")
        return new Response(Bun.file(new URL("../agent/icon.png", import.meta.url)));
      if (request.method === "GET" && pathname === "/state") return Response.json(snapshot());
      if (request.method !== "POST" || pathname !== "/event") return new Response(null, { status: 404 });
      if (request.headers.get("origin") !== `http://${expected}` || request.headers.get("content-type") !== "application/json")
        return new Response("Local editor only", { status: 403 });
      try {
        const { name, args } = await request.json();
        const result = await app.send(name, args);
        return Response.json({ ...snapshot(), result });
      } catch (error) {
        return Response.json({ error: String(error) }, { status: 400 });
      }
    },
  });
  console.log(`Paper Holiday preview at ${server.url} (scripted responses, in-memory edits)`);
  return server;
}
