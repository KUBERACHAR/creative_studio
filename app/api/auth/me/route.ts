import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { usageForUser } from "@/lib/conversations";
import { handle } from "@/lib/http";

export const GET = handle(async () => {
  const user = await requireUser();
  return NextResponse.json({ user, usage: usageForUser(user.id), falConfigured: Boolean(process.env.FAL_KEY) });
});
