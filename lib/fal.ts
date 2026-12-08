import { createFalClient, type FalClient } from "@fal-ai/client";
import { HttpError } from "./auth";

/**
 * Server-only fal client. FAL_KEY is read here and nowhere else; the browser
 * never talks to fal directly — every call is proxied through our API routes.
 */
let client: FalClient | null = null;

export function fal(): FalClient {
  if (!process.env.FAL_KEY) {
    throw new HttpError(500, "FAL_KEY is not configured on the server. Add it to .env.local and restart.");
  }
  if (!client) {
    client = createFalClient({
      credentials: process.env.FAL_KEY,
      retry: { maxRetries: 3 },
    });
  }
  return client;
}

export function agent() {
  return fal().agent;
}
