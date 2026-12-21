import "server-only";
import Anthropic from "@anthropic-ai/sdk";

// Haiku-class model: the team's Anthropic workspace has a $20/month cap.
export const CLAUDE_MODEL = "claude-haiku-5-5";

let client: Anthropic | null = null;
export function claude(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}
