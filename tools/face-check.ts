// Crops a face from a local photo with a given box and writes it out.
//   bun tools/face-check.ts photo cx cy rx ry → local/photos/face.jpg
import { readFileSync } from "node:fs";
import { cropFace, imageSize } from "../src/agent/faces.ts";
const [photo, ...nums] = process.argv.slice(2);
const bytes = new Uint8Array(readFileSync(photo!));
console.log(imageSize(bytes));
const url = await cropFace(bytes, photo!.endsWith(".png") ? "image/png" : "image/jpeg", nums.map(Number) as never);
await Bun.write("local/photos/face.jpg", Buffer.from(url.split(",")[1]!, "base64"));
console.log("local/photos/face.jpg", Math.round(url.length / 1024), "KB as data URL");
