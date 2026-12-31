# Keeps picked cuts from a /library run in library/cut/ and rebuilds its index.
#   python3 tools/keep-cuts.py local/spike/library-v2.json window-frame=2 city-skyline=3
import json, os, re, sys
src, picks = sys.argv[1], dict(a.split("=") for a in sys.argv[2:])
rows = [r for r in json.load(open(src))["spike"] if r["ok"]]
groups = {}
for r in rows: groups.setdefault(r["what"].replace("library:", ""), []).append(r)
sets = dict(re.findall(r'id: "([^"]+)", set: "([^"]+)"', open("library/prompts.ts").read()))
for id_, n in picks.items():
    a = groups[id_][int(n) - 1]["asset"]
    a["id"], a["source"] = id_, "starter"
    tags = [t.lower() for t in a.get("tags", [])]
    for t in (sets[id_], id_):
        if t not in tags: tags.insert(0, t)
    a["tags"] = tags[:12]
    json.dump(a, open(f"library/cut/{id_}.json", "w"), separators=(",", ":"))
ids = sorted(f[:-5] for f in os.listdir("library/cut") if f.endswith(".json"))
lines = ["// The model-cut starter pieces, picked from several cuts each (see library/prompts.ts).",
         "// Rebuilt by tools/keep-cuts.py; edit library/cut/*.json, not this list.",
         'import type { Asset } from "../../src/paper/types.ts";']
lines += [f'import a{i} from "./{id_}.json";' for i, id_ in enumerate(ids)]
lines += ["", "export const CUT: Asset[] = [" + ", ".join(f"a{i}" for i in range(len(ids))) + "] as Asset[];"]
open("library/cut/index.ts", "w").write("\n".join(lines) + "\n")
print(len(ids), "cut pieces in the library")
