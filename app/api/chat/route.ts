import { z } from "zod";
import type { AgentInputContent, AgentRequest } from "@fal-ai/client";
import { HttpError, requireUser } from "@/lib/auth";
import {
  createConversation,
  getConversation,
  insertAssistantPlaceholder,
  insertUserMessage,
  markAssistantFailed,
} from "@/lib/conversations";
import { agent } from "@/lib/fal";
import { handle, ndjson, pumpAgentStream, errorMessage } from "@/lib/http";
import { getSkill } from "@/lib/skills";
import type { Attachment } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // Vercel Hobby limit; the browser re-attaches automatically if cut off

const AttachmentSchema = z.object({
  kind: z.enum(["image", "video", "audio", "file", "artifact"]),
  url: z.string().url(),
  mimeType: z.string().optional(),
  name: z.string().max(300).optional(),
  artifactId: z.string().optional(),
});

const Body = z.object({
  conversationId: z.string().optional(),
  text: z.string().max(100_000).default(""),
  attachments: z.array(AttachmentSchema).max(39).default([]),
  skillId: z.string().optional(),
  overrides: z
    .object({
      agentModel: z.string().optional(),
      preferredModels: z.record(z.string(), z.string()).optional(),
      reviewBeforeGenerating: z.boolean().optional(),
    })
    .default({}),
});

/** Map our attachments onto fal Agent input content parts. */
function toInputParts(text: string, attachments: Attachment[]): AgentInputContent[] {
  const parts: AgentInputContent[] = [];
  if (text.trim()) parts.push({ type: "input_text", text });
  for (const a of attachments) {
    if (a.kind === "artifact" && a.artifactId) {
      parts.push({ type: "fal.input_artifact", artifact_id: a.artifactId });
    } else if (a.kind === "image") {
      parts.push({ type: "input_image", image_url: a.url });
    } else {
      parts.push({ type: "input_file", file_url: a.url, ...(a.mimeType ? { mime_type: a.mimeType } : {}) });
    }
  }
  return parts;
}

export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request");
  const body = parsed.data;
  const falAgent = agent(); // fails fast (before writing anything) if FAL_KEY is missing
  if (!body.text.trim() && body.attachments.length === 0) throw new HttpError(400, "Prompt is empty");

  // Expand a saved skill (one-click recipe) into the prompt.
  let text = body.text;
  let skillModels: Record<string, string> = {};
  if (body.skillId) {
    const skill = await getSkill(user.id, body.skillId);
    if (!skill) throw new HttpError(404, "Skill not found");
    text = skill.promptTemplate.includes("{{input}}")
      ? skill.promptTemplate.replaceAll("{{input}}", body.text.trim() || "something surprising")
      : `${skill.promptTemplate}${body.text.trim() ? `\n\n${body.text.trim()}` : ""}`;
    skillModels = skill.preferredModels;
  }

  const conversation = body.conversationId
    ? await getConversation(user.id, body.conversationId)
    : await createConversation(user.id, text.split("\n")[0].slice(0, 60) || "New chat");

  const attachments = body.attachments as Attachment[];
  const userMessage = await insertUserMessage(conversation.id, text, attachments);
  const assistantId = await insertAssistantPlaceholder(conversation.id);

  const preferredModels = { ...skillModels, ...(body.overrides.preferredModels ?? {}) };
  const overrides: NonNullable<NonNullable<AgentRequest["fal"]>["generation_settings_overrides"]> = {};
  if (Object.keys(preferredModels).length) overrides.preferredModels = preferredModels;
  if (body.overrides.reviewBeforeGenerating !== undefined) {
    overrides.reviewBeforeGenerating = body.overrides.reviewBeforeGenerating;
  }

  const input: AgentRequest["input"] =
    attachments.length === 0 ? text : [{ role: "user", content: toInputParts(text, attachments) }];

  const request: AgentRequest = {
    input,
    ...(conversation.fal_conversation_id ? { conversation: conversation.fal_conversation_id } : {}),
    ...(body.overrides.agentModel ? { model: body.overrides.agentModel } : {}),
    fal: {
      on_ambiguity: "ask",
      ...(Object.keys(overrides).length ? { generation_settings_overrides: overrides } : {}),
    },
  };

  const ctx = { userId: user.id, conversationId: conversation.id, messageId: assistantId, prompt: text };

  return ndjson(async (send) => {
    send({
      type: "start",
      conversation: { id: conversation.id, title: conversation.title, updatedAt: conversation.updated_at },
      userMessage,
      assistantMessageId: assistantId,
    });
    try {
      const iter = falAgent.stream(request, { idempotencyKey: `chat-${assistantId}` });
      await pumpAgentStream(iter, ctx, send);
    } catch (err) {
      await markAssistantFailed(assistantId, errorMessage(err));
      throw err;
    }
  });
});
