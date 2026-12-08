import { requireUser } from "@/lib/auth";
import { findAssistantByResponse, lastUserPrompt } from "@/lib/conversations";
import { agent } from "@/lib/fal";
import { handle, ndjson, pumpAgentStream } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // Vercel Hobby limit; the browser re-attaches automatically if cut off

type Ctx = { params: Promise<{ id: string }> };

/** Re-attach to an in-flight response (e.g. after a page reload or dropped connection). */
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const owner = await findAssistantByResponse(user.id, id);
  const a = agent();
  const ctx = {
    userId: user.id,
    conversationId: owner.conversation_id,
    messageId: owner.message_id,
    prompt: await lastUserPrompt(owner.conversation_id),
  };
  return ndjson((send) => pumpAgentStream(a.responses.stream(id), ctx, send));
});
