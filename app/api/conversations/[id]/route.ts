import { NextResponse } from "next/server";
import { HttpError, requireUser } from "@/lib/auth";
import {
  assetMapFor,
  deleteConversation,
  getConversation,
  listMessages,
  renameConversation,
} from "@/lib/conversations";
import { agent } from "@/lib/fal";
import { handle } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const c = await getConversation(user.id, id);
  return NextResponse.json({
    conversation: { id: c.id, title: c.title, updatedAt: c.updated_at, falConversationId: c.fal_conversation_id },
    messages: await listMessages(c.id),
    assets: await assetMapFor(c.id),
  });
});

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { title?: string };
  if (!body.title?.trim()) throw new HttpError(400, "Title is required");
  await renameConversation(user.id, id, body.title.trim());
  return NextResponse.json({ ok: true });
});

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const c = await getConversation(user.id, id);
  await deleteConversation(user.id, id);
  // Best effort: also remove the conversation on fal's side.
  if (c.fal_conversation_id && process.env.FAL_KEY) {
    await agent().conversations.delete(c.fal_conversation_id).catch(() => undefined);
  }
  return NextResponse.json({ ok: true });
});
