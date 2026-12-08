import { NextResponse } from "next/server";
import { z } from "zod";
import { createUser, HttpError, startSession } from "@/lib/auth";
import { handle } from "@/lib/http";

const Body = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

export const POST = handle(async (req: Request) => {
  if ((process.env.ALLOW_SIGNUP ?? "true").toLowerCase() === "false") {
    throw new HttpError(403, "Sign-ups are disabled on this server");
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid input");
  const user = await createUser(parsed.data.email, parsed.data.name, parsed.data.password);
  await startSession(user.id);
  return NextResponse.json({ user });
});
