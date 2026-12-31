// Injected only by the standalone preview, before the scene registers its views.
(() => {
  const views = new Map(), families = new Map();
  let previous = { views: {}, families: {} };
  const changed = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
  function apply(next) {
    for (const [name, callback] of families) {
      const old = previous.families[name] || {};
      const items = next.families[name];
      for (const key of new Set([...Object.keys(old), ...Object.keys(items)]))
        if (changed(old[key], items[key])) callback(key, items[key] ?? null, false);
    }
    for (const [name, callback] of views)
      if (changed(previous.views[name], next.views[name])) callback(next.views[name], false);
    previous = next;
  }

  // Serialize snapshots so an earlier selection never overwrites a later edit.
  let queue = new Promise(resolve => document.addEventListener("DOMContentLoaded", resolve))
    .then(() => fetch("/state")).then(response => response.json()).then(apply);
  window.kit = {
    standalone: true,
    view: (name, callback) => views.set(name, callback),
    family: (name, callback) => families.set(name, callback),
    onTurn() {}, // No chat turns in this preview.
    send(name, args) {
      const pending = queue.then(async () => {
        const response = await fetch("/event", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, args }),
        });
        const data = await response.json();
        if (!response.ok) throw Error(data.error || response.statusText);
        apply(data);
        return data.result;
      });
      queue = pending.catch(() => {});
      return pending;
    },
  };
  window.scene = {
    async saveFile(name, bytes) {
      const url = URL.createObjectURL(new Blob([bytes]));
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return { name };
    },
  };
})();
