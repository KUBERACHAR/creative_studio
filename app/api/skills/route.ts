import { NextResponse } from "next/server";
import { HttpError, requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { createSkill, listSkills, SkillBody } from "@/lib/skills";


export const GET = handle(async () => {
  const user = await requireUser();
  return NextResponse.json({ skills: await listSkills(user.id) });
});

export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const parsed = SkillBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid skill");
  return NextResponse.json({ skill: await createSkill(user.id, parsed.data) });
});
