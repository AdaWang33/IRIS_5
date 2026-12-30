# SignChef

IRIS 5 Hackathon web app: cook hands-free with sign language.
Next.js 16 on Vercel, Sign-Speak IRIS 5 realtime recognition, Claude Haiku for answers from the recipe.
Installable on Android as a PWA.

## How it works

1. Home: type a dish and press **Search it** (the camera stays off here), or **Give me some inspiration**.
2. Recipe page, then **Start cooking**, then a camera explainer and **Turn on camera**.
3. Cooking: prep steps, "Ready to cook?", then cook steps. The camera stays on until you leave the Congratulations page.
   - An **open palm** held for about half a second wakes SignChef. This runs on the device (MediaPipe); no video goes to Sign-Speak before it.
   - After the wake sign, video goes to Sign-Speak until your hands drop (10 s max).
   - Simple signs (NEXT, BACK, REPEAT, INGREDIENTS, TIMER 5 MINUTES, STOP TIMER, FINISH COOKING) run in the browser.
   - Anything else goes to `/api/ask` (Claude), which answers only from the recipe. Claude must quote the recipe line it used; if that quote is not in the recipe, the answer is blocked. Off-topic questions are declined. Answers show as text in the RESPONSE panel.
   - When a timer ends, the whole screen flashes. An open palm (or a tap) stops it.
4. **Finish cooking**, the FINISH COOKING sign, or NEXT on the last step opens "Congratulations! You made it!". The camera stays on there: wake and sign BACK (or press Back) to return to the last step with no new camera prompt, or NEXT to go on. Going on to the results card turns the camera off.

`/demo` is a scripted walkthrough: each open palm plays the next signing clip, with preset captions and replies. It does not call Sign-Speak or Claude.

## Run locally

```
npm install
npm run dev        # http://localhost:3000, /spike for the test page
npm test           # vitest: commands, search, session state machine
npm run lint
```

Keys live only in Vercel. Locally, the screens work without them, but sign reading and Claude answers are off.

## Environment variables (Vercel > Settings > Environment Variables)

See `.env.example`. Keys are server-side only; never commit, print or share real values.

## API routes (all rate-limited per IP)

| Route | Limit | Does |
|---|---|---|
| `POST /api/realtime-secret` `{purpose}` | 10/hr | Mints a one-session Sign-Speak client secret. `cook` = recognition + avatar, `search` = recognition only, `spike-sad` = recognition with Sign Activity Detection (preview). |
| `POST /api/ask` `{text, recipeId, stepIndex}` | 60/hr | Claude Haiku (`claude-haiku-5-5`, low effort, short prompt) turns signed text into a command or a 25-word answer backed by a quoted recipe line. |
| `POST /api/avatar` `{text}`, `GET /api/avatar?id=` | 30/hr | Pre-renders step clips (script only), and returns a fresh video URL for a clip. |
| `POST /api/feedback` | 20/hr | Not used by the app now. Saves ratings to Supabase (RLS on, no public policies). |
| `GET /api/avatars` | 60/hr | Not used by the app now. Lists Sign-Speak avatars. |
| `GET /api/status` | – | Says which server keys are set (yes/no only). |

## Budget rules

- Avatar clips are made **once per recipe** with `scripts/prerender-avatars.mjs`, never per user or session (about $0.40/min).
  ```
  node scripts/prerender-avatars.mjs --dry-run
  node --env-file=.env.local scripts/prerender-avatars.mjs --recipe eggs
  ```
  Then commit `data/avatar-clips.json`.
- Recognition (about $0.05/min) only gets video after the wake sign.
- Vercel Hobby and Supabase free only. The free Supabase project pauses after about a week idle: open it before demos.

## Layout

- `app/` routes, `app/spike` go/no-go test page, `app/translate` bare camera-to-text IRIS test, `app/test-videos` avatar reference clips read back by IRIS, `app/demo` scripted walkthrough
- `components/` screens (`SignChefApp` holds the flow)
- `lib/session.ts` flow state machine, `lib/commands.ts` sign-to-command rules, `lib/search.ts` recipe search
- `public/mediapipe/` wake-sign wasm, copied from node_modules before dev and build (not committed)
- `lib/client/` Sign-Speak WebRTC session, MediaPipe wake detector, kitchen timers
- `lib/server/` rate limit, Sign-Speak and Claude helpers
- `data/recipes.json` built-in recipes (prep and cook steps)

<!-- deploy trigger -->

