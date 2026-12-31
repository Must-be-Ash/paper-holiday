// Shared bits of the local review pages: a vote box per item, and the script
// that saves votes and notes to the review server (tools/review-server.ts).
export const vote = (id: string) => `<div class="vote" data-id="${id}"><button type="button" data-v="up">👍</button><button type="button" data-v="down">👎</button><textarea placeholder="Note (optional)"></textarea></div>`;

export const REVIEW_STYLE = `<style>body{margin:24px;background:#e9e4da;font-family:system-ui;color:#2f2c2b;max-width:1200px}.row{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px}figure{margin:0;width:220px;display:flex;flex-direction:column;gap:4px}figcaption{font-size:11px}.cards svg{max-width:100%;height:auto}
.vote{display:flex;gap:4px;align-items:flex-start;flex-wrap:wrap}.vote button{font-size:18px;border:1px solid #bbb;background:#fff;border-radius:6px;padding:2px 8px;cursor:pointer;opacity:.55}.vote button.on{opacity:1;border-color:#2f6b45;box-shadow:0 0 0 2px #2f6b45 inset}.vote button[data-v=down].on{border-color:#b3262f;box-shadow:0 0 0 2px #b3262f inset}
.vote textarea{flex:1 1 100%;min-height:32px;font:12px system-ui;border:1px solid #ccc;border-radius:6px;padding:4px}.group .vote{max-width:460px;margin-bottom:12px}.group .vote::before{content:"Whole prompt:";font-size:12px;width:100%}
#status{position:fixed;top:12px;right:12px;background:#2f2c2b;color:#fff;padding:6px 10px;border-radius:6px;font-size:12px}.q{background:#fff;border-radius:8px;padding:12px;margin:12px 0}</style>`;

export const REVIEW_STATUS = `<div id="status">Not saved yet</div>`;

export const REVIEW_SCRIPT = `<script>
const status = document.getElementById("status");
let state = {};
const save = async () => {
  status.textContent = "Saving…";
  try {
    const r = await fetch("/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(state) });
    status.textContent = r.ok ? "Saved ✓ " + new Date().toLocaleTimeString() : "Save failed";
  } catch { status.textContent = "Save failed: is the review server running?"; }
};
let timer;
const later = () => { clearTimeout(timer); timer = setTimeout(save, 600); };
const paint = (box) => { const v = state[box.dataset.id]?.vote; box.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === v)); };
fetch("/feedback").then((r) => r.ok ? r.json() : {}).then((saved) => {
  state = saved || {};
  document.querySelectorAll(".vote").forEach((box) => { box.querySelector("textarea").value = state[box.dataset.id]?.note ?? ""; paint(box); });
  status.textContent = Object.keys(state).length ? "Loaded your earlier feedback" : "Votes and notes save automatically";
}).catch(() => {});
document.querySelectorAll(".vote").forEach((box) => {
  const id = box.dataset.id;
  box.querySelectorAll("button").forEach((b) => b.onclick = () => {
    const cur = state[id] ?? {};
    state[id] = { ...cur, vote: cur.vote === b.dataset.v ? undefined : b.dataset.v };
    paint(box); save();
  });
  box.querySelector("textarea").oninput = (e) => { state[id] = { ...(state[id] ?? {}), note: e.target.value }; later(); };
});
</script>`;
