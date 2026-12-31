import { readFileSync } from "node:fs";
import { exportSvg } from "../src/export/picture.ts";
import { render } from "../src/paper/raster.ts";
import { STARTER_BY_ID } from "../library/starter/index.ts";
const s = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
const svg = exportSvg(s.project, (id: string) => s.assets?.[id] ?? STARTER_BY_ID.get(id));
await Bun.write(process.argv[3]!, (await render(svg, { width: 800 })).png);
