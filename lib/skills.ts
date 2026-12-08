import { z } from "zod";
import { all, get, run, now, newId } from "./db";

export const SkillBody = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(200).default(""),
  icon: z.string().trim().max(8).default("✨"),
  promptTemplate: z.string().trim().min(1).max(10_000),
  preferredModels: z.record(z.string(), z.string()).default({}),
});

export interface SkillRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  icon: string;
  prompt_template: string;
  preferred_models: string;
  created_at: number;
}

export interface Skill {
  id: string;
  name: string;
  description: string;
  icon: string;
  promptTemplate: string;
  preferredModels: Record<string, string>;
}

export function toSkill(r: SkillRow): Skill {
  let preferredModels: Record<string, string> = {};
  try {
    preferredModels = JSON.parse(r.preferred_models);
  } catch {}
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    icon: r.icon,
    promptTemplate: r.prompt_template,
    preferredModels,
  };
}

const DEFAULT_SKILLS: Array<Omit<Skill, "id">> = [
  {
    name: "Product hero shot",
    icon: "📸",
    description: "Studio-lit e-commerce product photo",
    promptTemplate:
      "Create a premium studio product photograph of {{input}}. Soft key light, subtle reflections on a seamless background, 4:3 aspect ratio, ultra-detailed, commercial quality.",
    preferredModels: {},
  },
  {
    name: "Cinematic clip",
    icon: "🎬",
    description: "Short cinematic video from an idea",
    promptTemplate:
      "Make a 5 second cinematic 16:9 video of {{input}}. Shallow depth of field, slow dolly-in, film grain, dramatic lighting.",
    preferredModels: {},
  },
  {
    name: "Lo-fi jingle",
    icon: "🎵",
    description: "Short instrumental music loop",
    promptTemplate: "Compose a 20 second lo-fi instrumental music loop that feels like {{input}}.",
    preferredModels: {},
  },
  {
    name: "3D collectible",
    icon: "🧸",
    description: "Image then 3D model of a stylized figure",
    promptTemplate:
      "Design a cute stylized vinyl collectible figure of {{input}} on a plain background, then turn that image into a 3D model.",
    preferredModels: {},
  },
];

export async function seedDefaultSkills(userId: string) {
  for (const s of DEFAULT_SKILLS) {
    await createSkill(userId, s);
  }
}

export async function listSkills(userId: string): Promise<Skill[]> {
  return (await all<SkillRow>("SELECT * FROM skills WHERE user_id = ? ORDER BY created_at, rowid", userId)).map(toSkill);
}

export async function createSkill(userId: string, s: Omit<Skill, "id">): Promise<Skill> {
  const id = newId();
  await run(
    `INSERT INTO skills (id, user_id, name, description, icon, prompt_template, preferred_models, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    userId,
    s.name,
    s.description,
    s.icon || "✨",
    s.promptTemplate,
    JSON.stringify(s.preferredModels ?? {}),
    now(),
  );
  return toSkill((await get<SkillRow>("SELECT * FROM skills WHERE id = ?", id))!);
}

export async function getSkill(userId: string, id: string): Promise<Skill | null> {
  const r = await get<SkillRow>("SELECT * FROM skills WHERE id = ? AND user_id = ?", id, userId);
  return r ? toSkill(r) : null;
}

export async function updateSkill(userId: string, id: string, s: Omit<Skill, "id">): Promise<Skill | null> {
  await run(
    `UPDATE skills SET name = ?, description = ?, icon = ?, prompt_template = ?, preferred_models = ?
      WHERE id = ? AND user_id = ?`,
    s.name,
    s.description,
    s.icon || "✨",
    s.promptTemplate,
    JSON.stringify(s.preferredModels ?? {}),
    id,
    userId,
  );
  return getSkill(userId, id);
}

export async function deleteSkill(userId: string, id: string) {
  return (await run("DELETE FROM skills WHERE id = ? AND user_id = ?", id, userId)).changes > 0;
}
