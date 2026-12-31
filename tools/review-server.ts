// Serves local/spike/review.html (and /styles: style-compare.html) on http://localhost:4799 and saves the
// owner's votes and notes to local/spike/feedback.json. Local only.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../local/spike/", import.meta.url);
const feedback = new URL("feedback.json", dir);
Bun.serve({
  hostname: "127.0.0.1",
  port: 4799,
  async fetch(req) {
    const { pathname } = new URL(req.url);
    if (pathname === "/feedback" && req.method === "POST") {
      // Merge, so each page only adds or changes its own items.
      const body = await req.json();
      const old = existsSync(feedback) ? JSON.parse(readFileSync(feedback, "utf8")) : {};
      writeFileSync(feedback, JSON.stringify({ ...old, ...body, _savedAt: new Date().toISOString() }, null, 2));
      return new Response("ok");
    }
    if (pathname === "/feedback")
      return Response.json(existsSync(feedback) ? JSON.parse(readFileSync(feedback, "utf8")) : {});
    const page = pathname === "/styles" ? "style-compare.html" : "review.html";
    return new Response(readFileSync(new URL(page, dir)), { headers: { "content-type": "text/html; charset=utf-8" } });
  },
});
console.log("review on http://localhost:4799");
