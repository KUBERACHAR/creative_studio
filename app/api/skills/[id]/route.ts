import { NextResponse } from "next/server";
import { HttpError, requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { deleteSkill, SkillBody, updateSkill } from "@/lib/skills";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const parsed = SkillBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid skill");
  const skill = await updateSkill(user.id, id, parsed.data);
  if (!skill) throw new HttpError(404, "Skill not found");
  return NextResponse.json({ skill });
});

export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  if (!await deleteSkill(user.id, id)) throw new HttpError(404, "Skill not found");
  return NextResponse.json({ ok: true });
});
