import type { Asset } from "../../src/paper/types.ts";
import { CUT } from "../cut/index.ts";
import { hillsFar, hillsNear, moon, sheet, snowBank, stars } from "./backdrop.ts";
import { cottage } from "./cottage.ts";
import { pineTree } from "./pine-tree.ts";
import { reindeer } from "./reindeer.ts";

/** Hand-made pieces first, then the model-cut starter pieces. */
export const STARTER: Asset[] = [reindeer, pineTree, cottage, hillsFar, hillsNear, snowBank, moon, stars, sheet, ...CUT];
export const STARTER_BY_ID = new Map(STARTER.map((a) => [a.id, a]));
