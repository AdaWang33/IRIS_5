// Copy MediaPipe's vision wasm files into public/mediapipe so the wake sign loads them from
// our own site, not a third-party CDN that some networks block. Runs before dev and build.
import { cp, mkdir } from "node:fs/promises";

const from = new URL("../node_modules/@mediapipe/tasks-vision/wasm/", import.meta.url);
const to = new URL("../public/mediapipe/", import.meta.url);
await mkdir(to, { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm", "vision_wasm_module_internal.js", "vision_wasm_module_internal.wasm"]) {
  await cp(new URL(f, from), new URL(f, to));
}
console.log("MediaPipe wasm copied to public/mediapipe");
