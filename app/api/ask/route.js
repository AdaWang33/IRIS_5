// TODO: send recognized text + recipe + current step to Claude; return command or answer.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  return Response.json({ type: "answer", text: "Not implemented yet.", echo: body?.text ?? null });
}
