import { NextResponse } from "next/server";
import { AgentProtocolError, AgentRequestError } from "@fal-ai/client";
import { HttpError } from "./auth";
import { persistSnapshot, plain, type StreamContext } from "./persist";
import { markAssistantFailed } from "./conversations";
import type { AgentResponseView } from "@fal-ai/client";

export function errorMessage(err: unknown): string {
  if (err instanceof AgentRequestError) return `fal Agent request failed: ${err.message}`;
  if (err instanceof AgentProtocolError) return `fal Agent protocol error: ${err.message}`;
  if (err instanceof Error) return err.message;
  return String(err);
}

/** Wrap a route handler so thrown HttpErrors become JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status >= 500) console.error(err);
      return NextResponse.json({ error: errorMessage(err) }, { status });
    }
  };
}

type Send = (event: Record<string, unknown>) => void;

/**
 * Newline-delimited JSON streaming response. The producer keeps running even if
 * the browser disconnects, so server-side persistence always completes.
 */
export function ndjson(producer: (send: Send) => Promise<void>): Response {
  const enc = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send: Send = (event) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(JSON.stringify(event) + "\n"));
        } catch {
          closed = true;
        }
      };
      producer(send)
        .catch((err) => send({ type: "error", message: errorMessage(err) }))
        .finally(() => {
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {}
          }
        });
    },
    cancel() {
      closed = true;
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

/**
 * Consume a fal Agent snapshot stream: persist every snapshot, forward it to
 * the browser. The SDK yields complete snapshots (not deltas) and ends when
 * the response is terminal or waiting for user input.
 */
export async function pumpAgentStream(
  iter: AsyncIterable<AgentResponseView>,
  ctx: StreamContext,
  send: Send,
) {
  let last: ReturnType<typeof plain> | null = null;
  ctx.pending ??= [];
  try {
    for await (const view of iter) {
      const snap = plain(view);
      last = snap;
      send({ type: "snapshot", messageId: ctx.messageId, snapshot: snap });
      await persistSnapshot(ctx, snap);
    }
    send({ type: "done", messageId: ctx.messageId, status: last?.status, phase: last?.fal.phase });
  } catch (err) {
    const msg = errorMessage(err);
    if (!last) await markAssistantFailed(ctx.messageId, msg).catch(() => undefined);
    send({ type: "error", messageId: ctx.messageId, message: msg });
  } finally {
    // On serverless the function may be frozen once the response ends, so finish
    // media mirroring first (bounded so a slow download cannot hang the request).
    if (ctx.pending.length) {
      await Promise.race([Promise.allSettled(ctx.pending), new Promise((r) => setTimeout(r, 60_000))]);
    }
  }
}
