import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { findAssistantByResponse, lastUserPrompt } from "@/lib/conversations";
import { agent } from "@/lib/fal";
import { handle } from "@/lib/http";
import { persistSnapshot, plain } from "@/lib/persist";

type Ctx = { params: Promise<{ id: string }> };

/** Cancel server-side execution (closing the stream alone does not stop work on fal). */
export const POST = handle(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const owner = await findAssistantByResponse(user.id, id);
  const view = plain(await agent().responses.cancel(id));
  await persistSnapshot(
    {
      userId: user.id,
      conversationId: owner.conversation_id,
      messageId: owner.message_id,
      prompt: await lastUserPrompt(owner.conversation_id),
    },
    view,
  );
  return NextResponse.json({ snapshot: view });
});
