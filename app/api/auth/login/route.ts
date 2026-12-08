import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, startSession, verifyLogin } from "@/lib/auth";
import { handle } from "@/lib/http";

const Body = z.object({ email: z.string().trim().toLowerCase(), password: z.string() });

export const POST = handle(async (req: Request) => {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Email and password are required");
  const user = await verifyLogin(parsed.data.email, parsed.data.password);
  await startSession(user.id);
  return NextResponse.json({ user });
});
