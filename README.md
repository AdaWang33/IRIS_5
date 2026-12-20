# SignChef

IRIS 5 Hackathon web app: cook hands-free with sign language.
Next.js on Vercel; Sign-Speak realtime recognition + avatar; Claude for answers; Supabase for feedback.

## Run locally
npm install && npm run dev

## Environment variables (Vercel > Settings > Environment Variables)
See .env.example. Keys are server-side only; never commit real values.

## API routes
- POST /api/realtime-secret — mint one-session Sign-Speak client secret
- POST /api/ask — recognized text -> command or answer (Claude, TODO)
- POST /api/avatar, GET /api/avatar?id= — pre-render signing clips
- POST /api/feedback — save ratings to Supabase
