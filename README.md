# Paper Holiday

Make holiday cards from layers of cut paper. Start with a template or describe a scene. Each cutout stays editable, down to the nose on a reindeer.

[Try Paper Holiday](https://app.agency/@ash/paper-holiday) · [How it works](SPEC.md) · [Apache 2.0](LICENSE)

![The Paper Holiday editor with a reindeer, a cabin and snow-covered fir trees under a crescent moon](docs/editor.jpg)

Try attaching two photos in the hosted app and asking **“Make my dog Santa and put me in front of the sleigh.”** Select a cutout, then select a part to pin a change. You can keep the result or undo it without rebuilding the card.

Switch between shadow box, construction paper, collage and gouache. Export a PNG, a 5 × 7 inch card PDF with bleed, or an eight-second MP4 loop in a browser with WebCodecs support.

## Run the editor locally

Use [Node.js](https://nodejs.org/) with npm and [Bun](https://bun.sh/). Tested with Node 24 and Bun 1.4.

```sh
git clone https://github.com/Must-be-Ash/paper-holiday.git
cd paper-holiday
npm ci --ignore-scripts
bun run preview
```

Open [127.0.0.1:4780](http://127.0.0.1:4780/). Click the style name at the top, drag the reindeer, undo the move, then try **Export → PNG**. Use `bun run preview --port 4790` to change the port.

The preview runs one in-memory session on your machine. Restarting the server clears it. The editor, document operations and downloads run locally. Model responses are scripted, and chat and photo uploads are available in the hosted app. No API key is needed for the preview or tests.

## Develop

```sh
bun run typecheck
bun run test
bun run build
```

The test command builds the scene before running the suite. The build embeds the scene in the agent and writes the bundle to `agent/dist/`. The three SDK archives in [vendor/](vendor/) allow installation without a private registry. The package is marked private to prevent accidental npm publication.

If you already have an Agency scene host, set `SCENE_HOST` to its `serve.ts` entry point or set `AGENCY_META` to the workspace containing `repos/agents/tools/scene-host/serve.ts`. Run `bun run dev` to use it. This command falls back to the local preview when no host is found. With the full host, setting `OPENROUTER_API_KEY` enables live model calls that may incur charges. Use `bun run preview` to force scripted operation.

## Contribute

For a new template, start in [templates.ts](src/doc/templates.ts). For a rendering change, see [the paper renderer](src/paper/render.ts). Include a test for behavior changes and a screenshot for visual changes. Use sample artwork you have permission to share. Keep private photos, generated cards, session files and logs in the ignored `local/` directory.

## License

Paper Holiday is licensed under [Apache 2.0](LICENSE). See [NOTICE](NOTICE) for SDK and Lucide credits. The bundled fonts have separate SIL Open Font Licenses for [Lilita One](assets/fonts/OFL.txt) and [Instrument Serif](assets/fonts/OFL-InstrumentSerif.txt).
