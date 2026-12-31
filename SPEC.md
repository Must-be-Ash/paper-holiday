# How Paper Holiday works

## A card is a document

A [project](src/doc/types.ts) records the canvas, background, style and ordered pieces. Each piece places an asset on the canvas. An [asset](src/paper/types.ts) groups closed SVG paths into named parts such as antlers, body and nose. Each shape has a paper color token. An anchor defines the point the piece stands on or hangs from.

The [starter library](library/starter/index.ts) combines hand-authored pieces with reviewed JSON cutouts from [library/cut](library/cut/). [Templates](src/doc/templates.ts) arrange them. The [formats](src/doc/formats.ts) define dimensions and safe margins for card, square, phone and wide layouts.

## Follow an edit

1. The [editor](scene/src/main.ts) sends an event to [the app](src/app.ts). For example, dragging the reindeer sends a transform operation.
2. [Document operations](src/doc/ops.ts) validate and apply the batch. If an operation fails, the project stays as it was.
3. [State management](src/agent/state.ts) records the prior project for undo and clears redo after a new edit. The editor supports up to 100 undo steps and 24 named versions.
4. The scene reads the updated project and its assets. The [renderer](src/paper/render.ts) applies the chosen palette, textures, shadows and transforms. Switching styles preserves the geometry.

For example, an edit event can carry this payload.

```json
{"ops": [{"op": "transform", "id": "reindeer", "x": 420}]}
```

See [the app tests](tests/app.test.ts) for edits, rollback, versions and persistence.

## Model-assisted changes

The [turn handler](src/agent/turn.ts) describes the document to the model. The agent can use library pieces or ask the [cutter](src/cutter/cut.ts) for new geometry. [Validation](src/cutter/validate.ts) checks the proposed shapes. A pin can target a single part. The [worker](src/agent/work.ts) coordinates cutting and checking, and [scope tests](tests/scope.test.ts) check that unrelated pieces remain unchanged.

For attached photos, the agent [normalizes orientation](src/agent/photos.ts), identifies the subjects and can [crop a face](src/agent/faces.ts) into a [paper doll](src/agent/rig.ts). A project can contain image data even after the original upload is removed. Treat saved state, versions and exports as private when working with personal photos.

## Runtime and output

- [The standalone server](src/preview.ts) binds to loopback and uses the SDK test harness with scripted responses. Its [browser bridge](src/preview-client.js) serializes events and forwards snapshots to the editor. This is a single-user development preview.
- [The agent entry point](src/main.ts) uses the scene runtime and [manifest](agent/agent.json). The host provides session isolation, model access and file storage. When set, `STATE_ROOT` holds the project and `FILES_ROOT` or `ARTIFACTS_ROOT` provides session files.
- [Browser exports](scene/src/exporter.ts) use the document to render pictures, print cards and moving cards. [Agent exports](src/agent/exporter.ts) support delivery through chat.
- [Evaluation scenarios](evals/scenarios.ts) exercise the sandbox separately from the scripted test suite. They require a configured host and may use live models. Supply your own local photo fixtures for photo scenarios.
