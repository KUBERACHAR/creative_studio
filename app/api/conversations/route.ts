import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { createConversation, listConversations } from "@/lib/conversations";
import { handle } from "@/lib/http";

export const GET = handle(async () => {
  const user = await requireUser();
  return NextResponse.json({ conversations: await listConversations(user.id) });
});

export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const body = (await req.json().catch(() => ({}))) as { title?: string };
  const c = await createConversation(user.id, body.title ?? "New chat");
  return NextResponse.json({ conversation: { id: c.id, title: c.title, updatedAt: c.updated_at } });
});
