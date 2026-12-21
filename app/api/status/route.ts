import { connection } from "next/server";

// Which server keys are set (yes/no only, never the values), to tell a missing key from a broken one.
export async function GET() {
  await connection();
  return Response.json({
    signSpeak: Boolean(process.env.SIGN_SPEAK_API_KEY),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
    supabase: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY),
  });
}
