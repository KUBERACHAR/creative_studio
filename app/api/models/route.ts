import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { agent } from "@/lib/fal";
import { handle } from "@/lib/http";
import { GENERATION_TASKS, type AgentGenerationTask } from "@/lib/types";

export const runtime = "nodejs";

/** fal model-gallery categories that correspond to each generation task. */
const CATEGORY_FOR: Record<AgentGenerationTask, string> = {
  "text-to-image": "text-to-image",
  "text-to-video": "text-to-video",
  "image-to-video": "image-to-video",
  music: "text-to-audio",
  "text-to-speech": "text-to-speech",
  "sound-effects": "text-to-audio",
  "image-to-3d": "image-to-3d",
};

type Payload = {
  agentModels: Array<{ id: string; label: string; tag?: string }>;
  mediaModels: Partial<Record<AgentGenerationTask, Array<{ id: string; title: string }>>>;
  errors: string[];
};
let cache: { at: number; data: Payload } | null = null;
const TTL = 10 * 60_000;

export const GET = handle(async () => {
  await requireUser();
  if (cache && Date.now() - cache.at < TTL) return NextResponse.json(cache.data);
  const a = agent();
  const errors: string[] = [];
  const agentModels = await a.models.listAgentModels().catch((e: Error) => {
    errors.push(`agent models: ${e.message}`);
    return [];
  });
  const mediaModels: Payload["mediaModels"] = {};
  await Promise.all(
    GENERATION_TASKS.map(async ({ task }) => {
      try {
        const res = await a.models.list({ categories: [CATEGORY_FOR[task]], limit: 40 });
        mediaModels[task] = res.items.map((m) => ({ id: m.modelId || m.id, title: m.title }));
      } catch (e) {
        errors.push(`${task}: ${(e as Error).message}`);
        mediaModels[task] = [];
      }
    }),
  );
  const data = { agentModels, mediaModels, errors };
  if (errors.length === 0) cache = { at: Date.now(), data };
  return NextResponse.json(data);
});
