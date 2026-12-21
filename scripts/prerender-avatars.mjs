#!/usr/bin/env node
// Pre-render one signing-avatar clip per recipe step and save the generation ids in
// data/avatar-clips.json. Run once per recipe, then commit the JSON. The app fetches a
// fresh short-lived video URL for each id at cook time, so clips are never re-rendered
// per user or per session (budget rule: avatar generation costs about $0.40 a minute).
//
// Usage (from the repo root):
//   node scripts/prerender-avatars.mjs --dry-run                 # list what would render, spend nothing
//   node --env-file=.env.local scripts/prerender-avatars.mjs     # direct, with SIGN_SPEAK_API_KEY in .env.local
//   node scripts/prerender-avatars.mjs --via https://signchef.vercel.app   # through the deployed /api/avatar
// Options: --recipe <id> (only that recipe), --dry-run.
// Steps that already have a clip are skipped. The key is never printed.
// /api/avatar allows 30 renders an hour per IP, so with --via a full run may need two sittings.

import { readFile, writeFile } from "node:fs/promises";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const via = opt("--via")?.replace(/\/$/, "");
const onlyRecipe = opt("--recipe");

const API = "https://api.sign-speak.com/v1/sign/generations";
const MODEL = "slg.3.md";
const AVATAR = "default-female";
const CLIPS = new URL("../data/avatar-clips.json", import.meta.url);
const RECIPES = new URL("../data/recipes.json", import.meta.url);

const recipes = JSON.parse(await readFile(RECIPES, "utf8"));
const clips = JSON.parse(await readFile(CLIPS, "utf8"));

const todo = [];
for (const r of recipes) {
  if (onlyRecipe && r.id !== onlyRecipe) continue;
  for (const s of r.steps) if (!clips[s.text] && !todo.includes(s.text)) todo.push(s.text);
}
console.log(`${todo.length} step(s) need a clip${onlyRecipe ? ` in "${onlyRecipe}"` : ""}.`);
if (dryRun || todo.length === 0) {
  todo.forEach((t) => console.log(" -", t));
  process.exit(0);
}

const key = process.env.SIGN_SPEAK_API_KEY;
if (!via && !key) {
  console.error("Set SIGN_SPEAK_API_KEY (e.g. node --env-file=.env.local ...) or pass --via <deployed url>.");
  process.exit(1);
}

async function start(text) {
  const res = via
    ? await fetch(`${via}/api/avatar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      })
    : await fetch(API, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: MODEL, input: { text }, avatar: AVATAR }),
      });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) throw new Error(`HTTP ${res.status} ${data?.error?.message ?? data?.error ?? ""}`);
  return data.id;
}

async function poll(id) {
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const res = via
      ? await fetch(`${via}/api/avatar?id=${encodeURIComponent(id)}`)
      : await fetch(`${API}/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${key}` } });
    const data = await res.json().catch(() => ({}));
    if (["completed", "failed", "canceled"].includes(data.status)) return data;
  }
  throw new Error("timed out waiting for the clip");
}

let seconds = 0;
for (const text of todo) {
  process.stdout.write(`Rendering: ${text.slice(0, 60)}… `);
  try {
    const id = await start(text);
    const done = await poll(id);
    if (done.status !== "completed") {
      console.log(done.status);
      continue;
    }
    clips[text] = id;
    seconds += done.output?.duration_sec ?? 0;
    await writeFile(CLIPS, JSON.stringify(clips, null, 2) + "\n");
    console.log(`ok (${done.output?.duration_sec ?? "?"}s)`);
  } catch (e) {
    console.log(`failed: ${e.message}`);
    if (/429/.test(e.message)) break;
  }
}
console.log(`Done. About ${Math.round(seconds)}s of video, roughly $${((seconds / 60) * 0.4).toFixed(2)}. Commit data/avatar-clips.json.`);
