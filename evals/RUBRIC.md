# How Paper Holiday is graded

Ten scenarios (`evals/scenarios.ts`), each a real person in a real moment, played against the
sandboxed agent with real models by `bun evals/run.ts`. Every line is scored 1–5; the gate is
**every line at least 4, and scope exactly 5**.

| Line | What 5 means | How it's measured |
|---|---|---|
| **Paper look** | Reads as a well-made layered paper card: balanced, nothing broken or floating | Vision judge (`/judge`, "look") and the owner's eye on `tools/eval-sheet.ts` |
| **Pieces read clearly** | Every piece is obviously what it's meant to be | Vision judge ("clarity") and the owner's eye |
| **Matches the ask** | Has what was asked, arranged sensibly | Vision judge ("match") |
| **Fixes stay in scope** | No pin ever changes anything it didn't point at | Code: every piece no pin pointed at is byte-identical before and after (`outOfScope` in the results). Any change = 1 |
| **Likeness** (photo runs) | The person says "that's us" | The owner, on `local/photos/dolls.html` |
| **Time to the first good card** | Library-only under 15 s; with new cuts under 2 min | `firstPictureSeconds` |
| **Cost per finished card** | At most ~6 cuts plus checks per card | `jobs` (cuts) and pins in the results |
| **Hand edits needed** | None to get a card worth sending | The owner's eye; the judge's "worst" line points at them |

Time scores: 5 ≤ 15 s (library) or ≤ 90 s (with cuts); 4 ≤ 30 s / ≤ 150 s; 3 ≤ 60 s / ≤ 240 s;
lower beyond. Cost: 5 ≤ 4 cuts, 4 ≤ 6, 3 ≤ 8.

Results: `evals/RESULTS.md` (dated, by version). Raw runs stay in `evals/results/` (gitignored:
they hold the photo reader's descriptions of real people).
