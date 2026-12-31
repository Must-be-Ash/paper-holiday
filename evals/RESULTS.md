# Grading results

The scores here are a first pass. **The owner judges the real quality**: look at the pictures
with `bun tools/eval-sheet.ts` (it writes `local/eval/sheet.html`) and score them yourself
against `RUBRIC.md`.

How each score is produced:
- **Scope (code, exact):** after every pin run, every piece no pin pointed at is compared byte
  for byte. This one is objective.
- **Look / clarity / match (a vision model):** the same model family that makes the cards
  rates a PNG of the finished card against the request. It's a cheap, consistent screen for
  regressions, not a substitute for a person's taste.
- **Time and cost:** measured from the run.

## Run 3 — 2026-11-27, v0.1.0 (sandbox, Sonnet 5.5 / Haiku 5.5)

| Scenario | Look | Clarity | Match | First picture | Cuts | Pins | Scope |
|---|---|---|---|---|---|---|---|
| Dana (kids, beagle, cabin) | 4 | 4 | 4 | 71 s | 2 | 3/3 ready | 5 |
| Omar (Hanukkah, Chicago) | 3 | 4 | 4 | 143 s | 2 | 1/1 ready | 5 |
| Single parent + cat by the fire | 2 | 3 | 2 | 108 s | 4 | – | – |
| Big family at the big house | 3 | 3 | 2 | 130 s | 6 | – | – |
| Minimal client card | 4 | 5 | 4 | 17 s | 0 | – | – |
| Diwali | 3 | 3 | 3 | 108 s | 4 | – | – |
| "Our street" | 2 | 4 | 3 | 141 s | 2 | – | – |
| Six pins at once | 4 | 4 | 3 | – | 0 | 6/6 ready | 5 |
| Photo → doll | 3 | 3 | 4 | 84 s | 1 | – | – |
| Lunar New Year | 4 | 3 | 4 | 140 s | 3 | – | – |

**What's solid:** fixes never leave their scope (5 in every run); pins land fast (17–24 s,
including six in parallel); pieces read clearly; library-only cards in under 20 s; cuts stay
cheap (0–6 per card).

**What's weak (the gate isn't met):** composition. Cards with several new subjects come out
bottom-heavy or scattered, with big empty bands (single parent, big family, our street). The
tidy pass and the layout rules helped Dana and Lunar New Year, not the rest. Colour fidelity
from words is loose (a "grey tabby" came out cream or black).

**Next, in order:** (1) a layout solver in code: grid slots by role (sky / setting / subjects)
instead of free coordinates from the model; (2) the tidy pass sees a numbered grid overlay so
its moves are exact; (3) the owner's own review of these pictures.

## Run 1 and 2 — 2026-11-26

Run 1: scope 5; look 3–4, clarity 3–4, match 3–4 (the starter reindeer stayed in described
scenes; the background fixer used a paper name that doesn't exist). Run 2: fixes for both,
plus the tidy pass; four scenarios lost to a model broker outage, which led to cuts that
always end and retry once, simpler.
