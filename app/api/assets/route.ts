import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";
import { handle } from "@/lib/http";

/** The signed-in user's media library (generated + uploaded), newest first. */
export const GET = handle(async () => {
  const user = await requireUser();
  const rows = await all<{
    id: string;
    conversation_id: string | null;
    source: string;
    fal_artifact_id: string | null;
    media_type: string | null;
    mime_type: string | null;
    remote_url: string;
    local_path: string | null;
    prompt: string | null;
    created_at: number;
  }>(`SELECT id, conversation_id, source, fal_artifact_id, media_type, mime_type, remote_url, local_path, prompt, created_at
       FROM assets WHERE user_id = ? ORDER BY created_at DESC LIMIT 200`,
    user.id,
  );
  return NextResponse.json({
    assets: rows.map((r) => ({ ...r, url: r.local_path ? `/api/media/${r.id}` : r.remote_url })),
  });
});
