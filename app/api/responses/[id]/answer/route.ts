import { z } from "zod";
import { HttpError, requireUser } from "@/lib/auth";
import { findAssistantByResponse, lastUserPrompt } from "@/lib/conversations";
import { agent } from "@/lib/fal";
import { handle, ndjson, pumpAgentStream } from "@/lib/http";
import { persistSnapshot, plain } from "@/lib/persist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // Vercel Hobby limit; the browser re-attaches automatically if cut off

const Answer = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("answers"),
    answers: z
      .array(
        z.object({
          question_id: z.string(),
          selected_option_ids: z.array(z.string()).max(20),
          text: z.string().max(2000).optional(),
        }),
      )
      .min(1)
      .max(20),
  }),
  z.object({ kind: z.literal("approval"), decision: z.enum(["approve", "reject"]) }),
]);

const Body = z.object({
  inputRequestId: z.string(),
  answer: Answer,
  /** Stable per form submission so retries never double-submit. */
  idempotencyKey: z.string().max(200).optional(),
});

type Ctx = { params: Promise<{ id: string }> };

/**
 * Human-in-the-loop: submit the user's form answer / approval decision to the
 * fal Agent, then stream the resumed execution of the SAME response id.
 */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const owner = await findAssistantByResponse(user.id, id);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid answer");
  const a = agent();
  const ctx = {
    userId: user.id,
    conversationId: owner.conversation_id,
    messageId: owner.message_id,
    prompt: await lastUserPrompt(owner.conversation_id),
  };

  const view = await a.responses.answer(
    id,
    { input_request_id: parsed.data.inputRequestId, answer: parsed.data.answer },
    { idempotencyKey: parsed.data.idempotencyKey ?? `answer-${parsed.data.inputRequestId}` },
  );
  await persistSnapshot(ctx, plain(view));

  return ndjson(async (send) => {
    send({ type: "snapshot", messageId: ctx.messageId, snapshot: plain(view) });
    await pumpAgentStream(a.responses.stream(id), ctx, send);
  });
});
